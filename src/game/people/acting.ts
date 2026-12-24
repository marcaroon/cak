import * as THREE from "three";
import type { Act } from "./acts";
import type { Motion, Sex } from "./motion";

interface Header {
  sex: Sex;
  name: Act;
  frames: number;
  seconds: number;
  speed: number;
  legs: number;
  loop: boolean;
  offset: number;
}

/** Satu gerakan, masih dalam bentuk ringkas; dibaca langsung tanpa dibongkar. */
export interface ActClip {
  name: Act;
  frames: number;
  seconds: number;
  loop: boolean;
  speed: number;
  /** Panjang kaki orang yang direkam; tinggi panggul mengikuti perbandingannya. */
  legs: number;
  turns: Int16Array;
  hips: Int16Array;
}

/** Isi clips-warga.bin dari tools/models/people.py. Susunannya sama dengan clips.bin. */
export class ActingLibrary {
  readonly bones: readonly string[];
  private readonly clips = new Map<string, ActClip>();

  constructor(buffer: ArrayBuffer) {
    const length = new DataView(buffer).getUint32(0, true);
    const { bones, clips } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as { bones: string[]; clips: Header[] };
    this.bones = bones;
    for (const { sex, name, frames, seconds, speed, legs, loop, offset } of clips) {
      const start = 4 + length + offset;
      const turns = new Int16Array(buffer, start, frames * bones.length * 4);
      this.clips.set(`${sex}:${name}`, { name, frames, seconds, loop, speed, legs, turns, hips: new Int16Array(buffer, start + turns.byteLength, frames * 3) });
    }
  }

  /** Beberapa gerakan hanya direkam untuk satu rangka; yang lain meminjamnya. */
  clip(sex: Sex, name: Act): ActClip | null {
    return this.clips.get(`${sex}:${name}`) ?? this.clips.get(`${sex === "m" ? "f" : "m"}:${name}`) ?? null;
  }

  has(sex: Sex, name: Act): boolean {
    return this.clips.has(`${sex}:${name}`);
  }

  /** Gerakan sebagai klip Three.js, untuk yang diputar oleh rangkanya sendiri seperti berjalan dan duduk. */
  motion(sex: Sex, name: Act, legs: number): Motion | null {
    const clip = this.clip(sex, name);
    if (!clip) return null;
    const { frames, seconds, turns, hips } = clip;
    const scale = legs / clip.legs;
    const count = this.bones.length;
    const times = Float32Array.from({ length: frames }, (_, i) => (i / (frames - 1)) * seconds);
    const tracks: THREE.KeyframeTrack[] = this.bones.map((bone, b) => {
      const values = new Float32Array(frames * 4);
      for (let f = 0; f < frames; f++) for (let k = 0; k < 4; k++) values[f * 4 + k] = turns[(f * count + b) * 4 + k] / 32767;
      return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
    });
    tracks.unshift(new THREE.VectorKeyframeTrack("Pelvis.position", times, Float32Array.from(hips, (v) => (v / 10000) * scale)));
    return { clip: new THREE.AnimationClip(name, seconds, tracks), seconds, speed: clip.speed * scale };
  }
}

/** Bagian badan yang digerakkan suatu gerakan. */
export type Region = "legs" | "trunk" | "head" | "armL" | "armR";
export function regionOf(bone: string): Region {
  if (/^(Pelvis|[LR](Thigh|Calf|Foot|Toe))/.test(bone)) return "legs";
  if (/^(Head|Neck)/.test(bone)) return "head";
  if (/^L/.test(bone)) return "armL";
  if (/^R/.test(bone)) return "armR";
  return "trunk";
}

const SEATED: ReadonlySet<Act> = new Set(["sitLook", "table", "tableThink", "tableEasy", "sit"]);
/** Gerak tangan yang tetap terlihat sambil berjalan, dan seberapa kuat. */
const MOVING: Partial<Record<Act, number>> = { tell: 0.55, chatter: 0.55, argue: 0.65, call: 1, callHear: 1 };
/** Gerak sekali jalan yang panjang dipotong pada detik ini. */
const LONGEST: Partial<Record<Act, number>> = { laugh: 6.5, guffaw: 7.5, ponder: 8, tableThink: 9, sip: 8.5, snap: 7 };
/** Lama peralihan masuk dan keluar, detik. */
const FADE = { in: 0.5, out: 0.55 };

interface Player {
  clip: ActClip;
  time: number;
  weight: number;
  once: boolean;
  until: number;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Menumpuk gerakan kegiatan di atas gerak dasar rangka. Tiap gerakan masuk dan
 * keluar perlahan, jadi mengobrol, tertawa, dan kembali berdiri menyambung
 * tanpa sentakan. Kaki tetap diatur gerak dasar selama orangnya berjalan.
 */
export class Acting {
  private readonly players: Player[] = [];
  private readonly regions: Region[];
  private readonly q = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly share: Record<Region, number> = { legs: 0, trunk: 0, head: 0, armL: 0, armR: 0 };
  private act: Act | null = null;

  constructor(private readonly library: ActingLibrary, private readonly sex: Sex, private readonly legs: number, private readonly bones: readonly THREE.Object3D[], private readonly pelvis: THREE.Object3D) {
    this.regions = library.bones.map(regionOf);
  }

  /** Gerakan berulang yang diinginkan; null kembali ke gerak dasar. */
  set(act: Act | null): void {
    if (act === this.act) return;
    this.act = act;
    const clip = act && this.library.clip(this.sex, act);
    // Mulai di titik acak supaya dua orang tidak bergerak seirama.
    if (clip) this.push({ clip, time: Math.random() * clip.seconds, weight: 0, once: false, until: Infinity });
  }

  /** Mainkan sekali di atas gerakan yang sedang berjalan. */
  once(act: Act): void {
    const clip = this.library.clip(this.sex, act);
    if (clip) this.push({ clip, time: 0, weight: 0, once: true, until: Math.min(LONGEST[act] ?? Infinity, clip.seconds) });
  }

  /** Gerak sekali jalan yang sedang berlangsung. */
  get playing(): Act | null {
    const top = this.players[this.players.length - 1];
    return top?.once && top.time < top.until - FADE.out ? top.clip.name : null;
  }

  /** Buang semuanya seketika, untuk badan yang dipakai orang lain. */
  reset(): void {
    this.players.length = 0;
    this.act = null;
  }

  private push(player: Player): void {
    const { players } = this;
    // Gerak berulang berada di bawah gerak sekali jalan.
    const top = players[players.length - 1];
    if (!player.once && top?.once) players.splice(players.findIndex((p) => p.once), 0, player);
    else players.push(player);
    if (players.length > 4) players.shift();
  }

  /** `moving` 0 diam sampai 1 berjalan; `seated` 0 berdiri sampai 1 duduk; `quiet` 1 saat isyarat lain sedang tampil. */
  apply(dt: number, moving: number, seated: number, quiet: number): void {
    const { players } = this;
    for (let i = players.length - 1; i >= 0; i--) {
      const p = players[i];
      p.time += dt;
      const wanted = p.once ? p.time < p.until - FADE.out : p.clip.name === this.act;
      // Yang digantikan tetap tampil di bawah sampai penggantinya penuh.
      const covered = !p.once && !wanted && this.act !== null && players.some((o, k) => k > i && !o.once);
      if (wanted) p.weight = Math.min(1, p.weight + dt / FADE.in);
      else if (!covered) p.weight -= dt / FADE.out;
      else if (players.some((o, k) => k > i && !o.once && o.weight >= 1)) p.weight = 0;
      if (p.weight <= 0) players.splice(i, 1);
    }
    for (const p of players) this.blend(p, smooth(clamp01(p.weight)), moving, seated, quiet);
  }

  /** Pose satu lengan dari gerakan ini, untuk memegang barang sambil melakukan hal lain. */
  hold(act: Act, side: "armL" | "armR", time: number, weight: number): void {
    const clip = this.library.clip(this.sex, act);
    if (!clip || weight <= 0) return;
    const { share } = this;
    share.legs = share.trunk = share.head = share.armL = share.armR = 0;
    share[side] = smooth(clamp01(weight));
    this.write(clip, time % clip.seconds);
  }

  private blend(p: Player, weight: number, moving: number, seated: number, quiet: number): void {
    const { name } = p.clip;
    const posture = SEATED.has(name) ? seated : 1 - seated;
    const w = weight * posture;
    const walk = (MOVING[name] ?? 0) * moving;
    const { share } = this;
    share.legs = w * (1 - moving) * (1 - quiet);
    share.trunk = share.legs;
    share.head = w * (1 - moving * 0.8) * (1 - quiet);
    // Isyarat lama memakai tangan kanan; tangan kiri boleh meneruskan kegiatannya.
    share.armL = share.armR = w * (1 - moving + walk) * (1 - quiet);
    if (w <= 0.001) return;
    this.write(p.clip, p.once ? Math.min(p.time, p.clip.seconds - 0.001) : p.time % p.clip.seconds);
  }

  private write(clip: ActClip, time: number): void {
    const { q, share, regions, bones } = this;
    const { turns, hips, frames } = clip;
    const count = bones.length;
    const f = (time / clip.seconds) * (frames - 1);
    const i = Math.min(frames - 2, Math.floor(f));
    const t = f - i;
    let a = i * count * 4;
    let b = a + count * 4;
    for (let k = 0; k < count; k++, a += 4, b += 4) {
      const w = share[regions[k]];
      if (w <= 0.001) continue;
      q.set(turns[a] + (turns[b] - turns[a]) * t, turns[a + 1] + (turns[b + 1] - turns[a + 1]) * t, turns[a + 2] + (turns[b + 2] - turns[a + 2]) * t, turns[a + 3] + (turns[b + 3] - turns[a + 3]) * t).normalize();
      if (w >= 0.999) bones[k].quaternion.copy(q);
      else bones[k].quaternion.slerp(q, w);
    }
    if (share.legs <= 0.001) return;
    const scale = this.legs / clip.legs / 10000;
    const h = i * 3;
    this.at.set(hips[h] + (hips[h + 3] - hips[h]) * t, hips[h + 1] + (hips[h + 4] - hips[h + 1]) * t, hips[h + 2] + (hips[h + 5] - hips[h + 2]) * t).multiplyScalar(scale);
    this.pelvis.position.lerp(this.at, share.legs);
  }
}
