import type { PerspectiveCamera } from "three";

const COLUMNS = 512;
const STEP = 5;
/** Tembok lebih jauh dari LAYERS × STEP meter tidak lagi dihitung sebagai penghalang. */
const LAYERS = 56;
const NEAR = 0.3;
/** Setengah tinggi pandangan pada jarak satu meter saat mengemudi (58 derajat). */
const USUAL = Math.tan((58 * Math.PI) / 360);

/**
 * Menjawab "apakah benda ini mungkin terlihat kamera?" untuk seluruh kota.
 *
 * Kota berdiri di tanah datar, jadi yang tertutup cukup dihitung dari garis
 * langit: untuk tiap kolom layar dan tiap jarak, seberapa tinggi tembok terdekat
 * menutup pandangan. Benda yang puncaknya di bawah garis itu tidak digambar.
 * Dihitung di CPU pada frame yang sama, sehingga tidak ada benda yang terlambat
 * muncul. Celah yang lebih sempit dari satu kolom (sekitar 4 piksel) bisa luput.
 */
export class Visibility {
  /** Alat uji: gambar semuanya, untuk membandingkan hasil dengan dan tanpa penyaringan. */
  everything = false;
  private readonly horizon = new Float32Array(COLUMNS * LAYERS);
  private x = 0;
  private y = 0;
  private z = 0;
  /** Arah pandang mendatar. */
  private fx = 0;
  private fz = 1;
  /** Seberapa besar benda tampak dibanding pandangan mengemudi biasa; lebih dari 1 saat kamera memperbesar. */
  power = 1;
  /** Setengah lebar pandangan pada jarak satu meter. */
  private reach = 1;
  private width = 1;
  /** Kamera menunduk atau mendongak curam: garis langit tidak berlaku, semua dianggap terlihat. */
  private open = true;

  begin(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    [this.x, this.y, this.z] = [e[12], e[13], e[14]];
    this.power = USUAL / (Math.tan((camera.fov * Math.PI) / 360) / camera.zoom);
    const flat = Math.hypot(e[8], e[10]);
    this.open = this.everything || flat < 0.3;
    if (this.open) return;
    const fx = (this.fx = -e[8] / flat);
    const fz = (this.fz = -e[10] / flat);
    const up = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    const side = up * camera.aspect;
    let reach = 0;
    for (const s of [-1, 1]) {
      for (const u of [-1, 1]) {
        const dx = -e[8] + e[0] * side * s + e[4] * up * u;
        const dz = -e[10] + e[2] * side * s + e[6] * up * u;
        const depth = dx * fx + dz * fz;
        if (depth < 0.05) {
          this.open = true;
          return;
        }
        reach = Math.max(reach, Math.abs(dx * fz - dz * fx) / depth);
      }
    }
    this.reach = reach + 0.02;
    this.width = (this.reach * 2) / COLUMNS;
    this.horizon.fill(-Infinity);
  }

  /** Tembok per lima angka: ax, az, bx, bz, tinggi. Sisi luarnya di arah (dz, -dx). */
  addWalls(walls: Float32Array, ox: number, oz: number): void {
    if (this.open) return;
    const { fx, fz, reach, width, horizon } = this;
    const [cx, cz] = [this.x - ox, this.z - oz];
    for (let i = 0; i < walls.length; i += 5) {
      const ax = walls[i] - cx;
      const az = walls[i + 1] - cz;
      const bx = walls[i + 2] - cx;
      const bz = walls[i + 3] - cz;
      // Punggung tembok tidak digambar, jadi tidak menutupi apa pun.
      if (ax * (bz - az) - az * (bx - ax) >= 0) continue;
      let da = ax * fx + az * fz;
      let db = bx * fx + bz * fz;
      if (da < NEAR && db < NEAR) continue;
      let la = ax * fz - az * fx;
      let lb = bx * fz - bz * fx;
      if (da < NEAR) {
        const t = (NEAR - da) / (db - da);
        la += (lb - la) * t;
        da = NEAR;
      } else if (db < NEAR) {
        const t = (NEAR - db) / (da - db);
        lb += (la - lb) * t;
        db = NEAR;
      }
      const layer = Math.ceil(Math.max(da, db) / STEP);
      if (layer >= LAYERS) continue;
      let u0 = la / da;
      let u1 = lb / db;
      let k0 = 1 / da;
      let k1 = 1 / db;
      if (u0 > u1) [u0, u1, k0, k1] = [u1, u0, k1, k0];
      if (u1 <= -reach || u0 >= reach || u1 - u0 < 1e-6) continue;
      // Kolom dianggap tertutup bila titik tengahnya tertutup.
      const from = Math.max(0, Math.ceil((u0 + reach) / width - 0.5));
      const to = Math.min(COLUMNS - 1, Math.floor((u1 + reach) / width - 0.5));
      const rise = walls[i + 4] - this.y;
      const slope = (k1 - k0) / (u1 - u0);
      for (let c = from; c <= to; c++) {
        // 1/jarak berubah lurus sepanjang layar.
        const h = rise * (k0 + slope * ((c + 0.5) * width - reach - u0)) - 0.002;
        const at = layer * COLUMNS + c;
        if (h > horizon[at]) horizon[at] = h;
      }
    }
  }

  /** Dipanggil setelah semua tembok masuk: yang menutup di dekat juga menutup di jauh. */
  finish(): void {
    if (this.open) return;
    const { horizon } = this;
    for (let i = COLUMNS; i < horizon.length; i++) if (horizon[i - COLUMNS] > horizon[i]) horizon[i] = horizon[i - COLUMNS];
  }

  /** Kotak sejajar sumbu yang berdiri di tanah setinggi `top`. */
  box(x0: number, z0: number, x1: number, z1: number, top: number): boolean {
    if (this.open) return true;
    const { fx, fz, reach } = this;
    let near = Infinity;
    let far = -Infinity;
    let u0 = Infinity;
    let u1 = -Infinity;
    let left = true;
    let right = true;
    for (let i = 0; i < 4; i++) {
      const dx = (i & 1 ? x1 : x0) - this.x;
      const dz = (i & 2 ? z1 : z0) - this.z;
      const d = dx * fx + dz * fz;
      const l = dx * fz - dz * fx;
      if (l < d * reach) right = false;
      if (-l < d * reach) left = false;
      if (d < near) near = d;
      if (d > far) far = d;
      if (l / d < u0) u0 = l / d;
      if (l / d > u1) u1 = l / d;
    }
    if (left || right || far <= 0) return false;
    return near < STEP || !this.hidden(u0, u1, near, far, top);
  }

  /** Benda bulat dilihat dari atas, berjari-jari `r`, setinggi `top`. */
  disc(x: number, z: number, r: number, top: number): boolean {
    if (this.open) return true;
    const dx = x - this.x;
    const dz = z - this.z;
    const d = dx * this.fx + dz * this.fz;
    const l = dx * this.fz - dz * this.fx;
    if (d + r <= 0 || Math.abs(l) - r > this.reach * (d + r)) return false;
    const near = d - r;
    if (near < STEP) return true;
    const far = d + r;
    return !this.hidden(Math.min((l - r) / near, (l - r) / far), Math.max((l + r) / near, (l + r) / far), near, far, top);
  }

  private hidden(u0: number, u1: number, near: number, far: number, top: number): boolean {
    const { horizon, width, reach } = this;
    const row = Math.min(LAYERS - 1, Math.floor(near / STEP)) * COLUMNS;
    const rise = top - this.y;
    const h = rise > 0 ? rise / near : rise / far;
    const to = Math.min(COLUMNS - 1, Math.floor((u1 + reach) / width));
    for (let c = Math.max(0, Math.floor((u0 + reach) / width)); c <= to; c++) if (horizon[row + c] < h) return false;
    return true;
  }
}
