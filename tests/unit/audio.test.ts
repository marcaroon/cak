import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import clips from "@/game/audio/clips.json";
import { GameAudio } from "@/game/audio/GameAudio";

const FOLDER = join(process.cwd(), "public/audio");

/** AudioContext tiruan: mencatat sumber yang dinyalakan, tanpa membunyikan apa pun. */
function fakeAudio() {
  const started: { loop: boolean; offset: number }[] = [];
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => {
    const n: Record<string, unknown> = { loop: false, stop() {}, disconnect() {}, connect: (to: unknown) => to };
    for (const key of ["gain", "frequency", "Q", "pan", "playbackRate", "threshold", "ratio"]) n[key] = param();
    n.start = (_: number, offset = 0) => started.push({ loop: n.loop as boolean, offset });
    return n;
  };
  class Context {
    state = "running";
    currentTime = 0;
    sampleRate = 48000;
    destination = node();
    createBuffer = () => ({ getChannelData: () => new Float32Array(16) });
    decodeAudioData = async () => ({ duration: 30 });
    close = async () => {};
    createGain = node;
    createBiquadFilter = node;
    createWaveShaper = node;
    createOscillator = node;
    createBufferSource = node;
    createStereoPanner = node;
    createDynamicsCompressor = node;
  }
  vi.stubGlobal("window", { AudioContext: Context });
  return started;
}

const settle = () => new Promise((done) => setTimeout(done, 20));

afterEach(() => vi.unstubAllGlobals());

describe("rekaman suara", () => {
  it("semua berkas ada, tidak ada yang tertinggal, dan totalnya kecil", () => {
    const files = Object.values(clips).map((c) => c.file);
    for (const f of files) expect(existsSync(join(FOLDER, f)), f).toBe(true);
    expect(readdirSync(FOLDER).sort()).toEqual([...files].sort());
    expect(files.reduce((sum, f) => sum + statSync(join(FOLDER, f)).size, 0)).toBeLessThan(1_100_000);
  });

  it("penanda bunyi pendek berada di dalam berkasnya", () => {
    const wav = readFileSync(join(FOLDER, clips.shots.file));
    const seconds = (wav.length - 44) / wav.readUInt32LE(28);
    const marks = Object.values(clips.shots.marks).flat();
    expect(marks.length).toBe(8);
    for (const [at, length] of marks) {
      expect(length).toBeGreaterThan(0.1);
      expect(at + length).toBeLessThanOrEqual(seconds);
    }
  });

  it("tidak diunduh selama suara dibisukan, dan diunduh sekali setelah dinyalakan", async () => {
    fakeAudio();
    const fetched = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    vi.stubGlobal("fetch", fetched);
    const audio = new GameAudio();
    audio.setVolume(0.7, true);
    audio.unlock();
    await settle();
    expect(fetched).not.toHaveBeenCalled();
    audio.setVolume(0.7, false);
    audio.setVolume(0.5, false);
    await settle();
    expect(fetched).toHaveBeenCalledTimes(Object.keys(clips).length);
  });

  it("langkah kaki memakai rekaman bila ada, dan tetap berbunyi bila unduhannya gagal", async () => {
    for (const ok of [true, false]) {
      const started = fakeAudio();
      vi.stubGlobal("fetch", async () => {
        if (!ok) throw new Error("jaringan putus");
        return { ok, arrayBuffer: async () => new ArrayBuffer(8) };
      });
      const audio = new GameAudio();
      audio.setVolume(0.7, false);
      audio.unlock();
      await settle();
      started.length = 0;
      audio.footstep(false);
      expect(started.length).toBe(1);
      const recorded = clips.shots.marks.step.some(([at]) => at === started[0].offset);
      expect(recorded).toBe(ok);
      audio.update({ kind: "motor", redline: 9000, wet: 0, rpm: 5000, throttle: 1, speed: 12, slip: 0, impact: 0 });
      audio.update({ kind: "hatchback", redline: 6400, wet: 0, rpm: 3000, throttle: 0, speed: 12, slip: 0, impact: 0 });
      audio.quiet();
    }
  });
});
