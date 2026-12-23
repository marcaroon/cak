const RAD = Math.PI / 180;
export const SURABAYA = { lat: -7.2575, lon: 112.738 };

/** Arah matahari di koordinat dunia (X timur, Y atas, Z selatan). Galat di bawah 0,1 derajat. */
export function sunDirection(time: number, out: { x: number; y: number; z: number }): number {
  const d = time / 86400e3 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const sidereal = (18.697374558 + 24.06570982441908 * d) * 15 + SURABAYA.lon;
  const h = sidereal * RAD - ra;
  const lat = SURABAYA.lat * RAD;
  // Komponen timur, utara, atas dari vektor satuan ke matahari.
  const east = -Math.cos(dec) * Math.sin(h);
  const north = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(h) * Math.sin(lat);
  const up = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(h) * Math.cos(lat);
  out.x = east;
  out.y = up;
  out.z = -north;
  return Math.asin(Math.max(-1, Math.min(1, up))) / RAD;
}

const WIB = 7 * 3600e3;
/** Jam dinding Surabaya sebagai pecahan 0..24, tidak bergantung zona waktu perangkat. */
export const hourOf = (time: number) => (((time + WIB) % 86400e3) + 86400e3) % 86400e3 / 3600e3;
/** Waktu pada hari yang sama di Surabaya dengan jam tertentu. */
export const atHour = (time: number, hour: number) => Math.floor((time + WIB) / 86400e3) * 86400e3 - WIB + hour * 3600e3;
export function clockText(time: number): string {
  const minutes = Math.floor(hourOf(time) * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}.${String(minutes % 60).padStart(2, "0")}`;
}
