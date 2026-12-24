import * as THREE from "three";

export type Sex = "m" | "f";
export type MotionName = "walk" | "stroll" | "run" | "breathe" | "idle" | "look" | "wave" | "listen" | "shrug" | "sit" | "sitDown" | "standUp" | "door" | PlayerMotion;
/** Isi clips-player.bin, hanya dimuat untuk pemain. Akhiran R berarti cerminannya: kaki kiri yang melangkah lebih dulu. */
export type PlayerMotion =
  | "walkStart" | "walkStop" | "runStart" | "runStop" | "walkStartR" | "walkStopR" | "runStartR" | "runStopR" | "sprint"
  | "turnLeft90" | "turnRight90" | "turnLeft180" | "turnRight180" | "crouchIn" | "crouchIdle" | "crouchOut" | "sitDownChair" | "standUpChair"
  | "photo" | "texting" | "drink" | "take" | "waveBig" | "deny" | "accept" | "dust" | "cheer";

interface ClipHeader {
  sex: Sex;
  name: MotionName;
  frames: number;
  seconds: number;
  speed: number;
  legs: number;
  loop: boolean;
  offset: number;
  /** Jejak akar tiap contoh: maju, ke kiri, putaran. */
  trail?: number[];
}

export interface Motion {
  clip: THREE.AnimationClip;
  seconds: number;
  /** Kecepatan maju asli klip untuk avatar ini, m/detik. */
  speed: number;
  trail?: Float32Array;
}

export type MotionSet = Partial<Record<MotionName, Motion>>;

/** Isi clips.bin dari tools/models/people.py: rotasi lokal tulang dan posisi panggul. */
export class MotionLibrary {
  private readonly clips: { header: ClipHeader; times: Float32Array; hips: Float32Array; turns: THREE.QuaternionKeyframeTrack[] }[];

  constructor(buffer: ArrayBuffer) {
    const length = new DataView(buffer).getUint32(0, true);
    const { bones, clips } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as { bones: string[]; clips: ClipHeader[] };
    const base = 4 + length;
    this.clips = clips.map((header) => {
      const { frames, seconds, offset } = header;
      const packed = new Int16Array(buffer, base + offset, frames * bones.length * 4);
      const places = new Int16Array(buffer, base + offset + packed.byteLength, frames * 3);
      const times = Float32Array.from({ length: frames }, (_, i) => (i / (frames - 1)) * seconds);
      const turns = bones.map((bone, b) => {
        const values = new Float32Array(frames * 4);
        for (let f = 0; f < frames; f++) for (let k = 0; k < 4; k++) values[f * 4 + k] = packed[(f * bones.length + b) * 4 + k] / 32767;
        return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
      });
      return { header, times, turns, hips: Float32Array.from(places, (v) => v / 10000) };
    });
  }

  /** Klip untuk satu avatar; tinggi panggul dan langkah mengikuti panjang kakinya. */
  for(sex: Sex, legs: number): MotionSet {
    const out: MotionSet = {};
    for (const { header, times, hips, turns } of this.clips) {
      // Beberapa gerakan hanya direkam untuk satu rangka; yang lain meminjamnya.
      if (header.sex !== sex && out[header.name]) continue;
      const scale = legs / header.legs;
      const track = new THREE.VectorKeyframeTrack("Pelvis.position", times, hips.map((v) => v * scale));
      out[header.name] = { clip: new THREE.AnimationClip(header.name, header.seconds, [track, ...turns]), seconds: header.seconds, speed: header.speed * scale, trail: header.trail && Float32Array.from(header.trail, (v, i) => (i % 3 === 2 ? v : v * scale)) };
    }
    return out;
  }
}
