import { describe, expect, it } from "vitest";
import type { Gate, RouteData } from "@/game/geo/mapTypes";
import { crossGate } from "@/game/modes/gates";
import { GhostPlayer, GhostRecorder, GHOST_STRIDE } from "@/game/modes/ghost";
import { LocalRecordStore, recordKey } from "@/game/modes/records";
import { RouteTracker } from "@/game/modes/RouteTracker";
import { TimeTrial, type TrialEvent } from "@/game/modes/TimeTrial";
import type { Pose } from "@/game/vehicle/VehicleSim";
import { route } from "./realMap";

const gate = (z: number, s = z): Gate => ({ x: 0, z, dx: 0, dz: 1, halfWidth: 5, s, street: "Jalan Uji" });
/** Rute lurus ke +Z dengan tiga checkpoint. */
const straight: RouteData = {
  id: "uji", title: "", subtitle: "", length: 30, start: gate(0), checkpoints: [gate(10), gate(20), gate(30)],
  path: [[0, 0], [0, 30]], edges: [], streets: [],
};
const DT = 1 / 60;

function drive(trial: TimeTrial, points: [number, number][]): TrialEvent[] {
  const events: TrialEvent[] = [];
  for (let i = 1; i < points.length; i++) events.push(...trial.step(DT, { x: points[i - 1][0], z: points[i - 1][1] }, { x: points[i][0], z: points[i][1] }));
  return events;
}
const line = (from: number, to: number, step: number, x = 0): [number, number][] => {
  const out: [number, number][] = [];
  for (let z = from; step > 0 ? z <= to : z >= to; z += step) out.push([x, z]);
  return out;
};

describe("gerbang", () => {
  it("mendeteksi lintasan di antara dua posisi, bukan hanya posisi akhir", () => {
    expect(crossGate(gate(10), { x: 0, z: 9.2 }, { x: 0, z: 11.2 })).toEqual({ direction: "forward", fraction: expect.closeTo(0.4, 6) });
  });
  it("membedakan arah", () => {
    expect(crossGate(gate(10), { x: 0, z: 11 }, { x: 0, z: 9 })?.direction).toBe("backward");
  });
  it("mengabaikan lintasan di luar lebar gerbang", () => {
    expect(crossGate(gate(10), { x: 5.2, z: 9 }, { x: 5.2, z: 11 })).toBeNull();
    expect(crossGate(gate(10), { x: -4.9, z: 9 }, { x: -4.9, z: 11 })).not.toBeNull();
  });
  it("tidak menghitung dua kali saat berhenti tepat di garis", () => {
    expect(crossGate(gate(10), { x: 0, z: 9 }, { x: 0, z: 10 })?.direction).toBe("forward");
    expect(crossGate(gate(10), { x: 0, z: 10 }, { x: 0, z: 10.5 })).toBeNull();
  });
});

describe("TimeTrial", () => {
  it("selesai dengan urutan dan arah yang benar, waktu dihitung di dalam langkah", () => {
    const trial = new TimeTrial(straight);
    trial.start();
    const events = drive(trial, line(0, 31, 0.8));
    expect(events.map((e) => e.type)).toEqual(["checkpoint", "checkpoint", "finish"]);
    expect(trial.state).toBe("finished");
    // Jarak 30 m dengan 0,8 m per langkah.
    expect(trial.time).toBeCloseTo((30 / 0.8) * DT, 9);
    expect(trial.splits).toHaveLength(3);
  });
  it("menolak checkpoint yang dilewati tidak berurutan", () => {
    const trial = new TimeTrial(straight);
    trial.start();
    // Memutari checkpoint 1, lalu melewati 2 dan 3.
    const events = drive(trial, [...line(0, 15, 1, 7), ...line(16, 31, 1, 7).map(([, z]) => [Math.max(0, 23 - z), z] as [number, number])]);
    expect(events.some((e) => e.type === "wrong-order")).toBe(true);
    expect(events.some((e) => e.type === "finish" || e.type === "checkpoint")).toBe(false);
    expect(trial.state).toBe("running");
    expect(trial.next).toBe(0);
  });
  it("menolak arah yang salah", () => {
    const trial = new TimeTrial(straight);
    trial.start();
    expect(drive(trial, line(12, 5, -1)).map((e) => e.type)).toEqual(["wrong-direction"]);
    expect(trial.next).toBe(0);
  });
  it("teleport membatalkan percobaan dan tidak bisa menghasilkan waktu", () => {
    const trial = new TimeTrial(straight);
    trial.start();
    const events = drive(trial, [[0, 0], [0, 9], [0, 31]]);
    expect(events).toEqual([{ type: "invalid", reason: "teleport" }]);
    expect(drive(trial, line(0, 31, 1))).toEqual([]);
    expect(trial.splits).toEqual([]);
  });
  it("timer tidak berjalan sebelum mulai", () => {
    const trial = new TimeTrial(straight);
    expect(drive(trial, line(0, 31, 1))).toEqual([]);
    expect(trial.time).toBe(0);
  });
});

describe("RouteTracker", () => {
  const tracker = new RouteTracker(route);
  it("membedakan lintasan pertama dan terakhir di Jalan Tunjungan", () => {
    const first = route.checkpoints[0];
    const last = route.checkpoints[route.checkpoints.length - 1];
    expect(Math.abs(tracker.locate(first.x, first.z, 0).s - first.s)).toBeLessThan(3);
    expect(Math.abs(tracker.locate(last.x, last.z, route.checkpoints.length - 1).s - last.s)).toBeLessThan(3);
  });
  it("potongan rute panjangnya sesuai permintaan", () => {
    const part = tracker.slice(500, 700);
    const length = part.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - part[i][0], p[1] - part[i][1]), 0);
    expect(length).toBeCloseTo(200, 6);
  });
});

const pose = (z: number, yaw: number): Pose => ({ x: 0, y: 0.5, z, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2) });

describe("ghost", () => {
  it("memutar ulang dengan interpolasi di antara sampel", () => {
    const rec = new GhostRecorder();
    for (let i = 0; i <= 60; i++) rec.record(i * DT, pose(i, i * 0.01));
    const player = new GhostPlayer(rec.finish());
    const out = pose(0, 0);
    expect(player.duration).toBeCloseTo(1, 6);
    expect(player.sample(33 * DT, out)).toBe(true);
    expect(out.z).toBeCloseTo(33, 4);
    expect(2 * Math.atan2(out.qy, out.qw)).toBeCloseTo(0.33, 4);
    // Mundur ke awal harus tetap benar.
    player.sample(3 * DT, out);
    expect(out.z).toBeCloseTo(3, 4);
    expect(player.sample(1.5, out)).toBe(false);
  });
  it("menolak rekaman rusak", () => {
    expect(GhostPlayer.isValid(new Float32Array(GHOST_STRIDE + 1))).toBe(false);
    expect(GhostPlayer.isValid(new Float32Array(GHOST_STRIDE * 2).fill(Number.NaN))).toBe(false);
    expect(GhostPlayer.isValid([1, 2, 3])).toBe(false);
    expect(GhostPlayer.isValid(new Float32Array(GHOST_STRIDE * 2))).toBe(true);
  });
});

describe("rekor lokal", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };
  const record = (time: number) => ({ time, splits: [time / 2, time], achievedAt: "2026-12-23T00:00:00.000Z" });

  it("hanya menyimpan waktu yang lebih cepat dan bertahan di instance baru", async () => {
    const storage = memory();
    const key = recordKey("uji", "v1");
    const store = new LocalRecordStore(storage, null);
    await store.save(key, record(100), new Float32Array(16));
    await store.save(key, record(120), new Float32Array(16));
    expect(new LocalRecordStore(storage, null).best(key)?.time).toBe(100);
    await store.save(key, record(90), new Float32Array(16));
    expect(new LocalRecordStore(storage, null).best(key)?.time).toBe(90);
  });
  it("memisahkan rute, versi peta, dan konfigurasi mobil", async () => {
    const store = new LocalRecordStore(memory(), null);
    await store.save(recordKey("uji", "v1"), record(100), new Float32Array(16));
    expect(store.best(recordKey("uji", "v2"))).toBeNull();
    expect(store.best(recordKey("lain", "v1"))).toBeNull();
    expect(store.best(recordKey("uji", "v1", "mobil-lain"))).toBeNull();
  });
  it("tahan terhadap isi penyimpanan yang rusak", () => {
    const storage = memory();
    storage.setItem("surabaya-drive:records", "{bukan json");
    expect(new LocalRecordStore(storage, null).best("x")).toBeNull();
    storage.setItem("surabaya-drive:records", JSON.stringify({ x: { time: "cepat" } }));
    expect(new LocalRecordStore(storage, null).best("x")).toBeNull();
  });
});
