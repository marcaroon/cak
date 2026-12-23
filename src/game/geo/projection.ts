/**
 * WGS 84 <-> koordinat lokal game lewat UTM zona 49S (EPSG:32749).
 *
 * Kontrak yang sama dengan tools/map/sbymap/projection.py:
 *   X = easting - originE,  Z = -(northing - originN),  1 unit = 1 meter.
 * Memakai deret Krüger orde 4; selisih terhadap pyproj diuji di tests/unit.
 */
const A = 6378137;
const F = 1 / 298.257223563;
const N1 = F / (2 - F);
const K0 = 0.9996;
const FALSE_EASTING = 500_000;
const FALSE_NORTHING = 10_000_000;
const CENTRAL_MERIDIAN = (111 * Math.PI) / 180;
const RECTIFYING_RADIUS = (A / (1 + N1)) * (1 + N1 ** 2 / 4 + N1 ** 4 / 64);
const E = Math.sqrt(F * (2 - F));

const ALPHA = [
  N1 / 2 - (2 / 3) * N1 ** 2 + (5 / 16) * N1 ** 3 + (41 / 180) * N1 ** 4,
  (13 / 48) * N1 ** 2 - (3 / 5) * N1 ** 3 + (557 / 1440) * N1 ** 4,
  (61 / 240) * N1 ** 3 - (103 / 140) * N1 ** 4,
  (49561 / 161280) * N1 ** 4,
];
const BETA = [
  N1 / 2 - (2 / 3) * N1 ** 2 + (37 / 96) * N1 ** 3 - (1 / 360) * N1 ** 4,
  (1 / 48) * N1 ** 2 + (1 / 15) * N1 ** 3 - (437 / 1440) * N1 ** 4,
  (17 / 480) * N1 ** 3 - (37 / 840) * N1 ** 4,
  (4397 / 161280) * N1 ** 4,
];

export interface MapOrigin {
  easting: number;
  northing: number;
}

export function lonLatToUtm(lon: number, lat: number): { easting: number; northing: number } {
  const phi = (lat * Math.PI) / 180;
  const dLambda = (lon * Math.PI) / 180 - CENTRAL_MERIDIAN;
  const s = Math.sin(phi);
  const t = Math.sinh(Math.atanh(s) - E * Math.atanh(E * s));
  const xi0 = Math.atan2(t, Math.cos(dLambda));
  const eta0 = Math.asinh(Math.sin(dLambda) / Math.hypot(t, Math.cos(dLambda)));
  let xi = xi0;
  let eta = eta0;
  ALPHA.forEach((a, i) => {
    const j = 2 * (i + 1);
    xi += a * Math.sin(j * xi0) * Math.cosh(j * eta0);
    eta += a * Math.cos(j * xi0) * Math.sinh(j * eta0);
  });
  return {
    easting: FALSE_EASTING + K0 * RECTIFYING_RADIUS * eta,
    northing: FALSE_NORTHING + K0 * RECTIFYING_RADIUS * xi,
  };
}

export function utmToLonLat(easting: number, northing: number): { lon: number; lat: number } {
  const xi = (northing - FALSE_NORTHING) / (K0 * RECTIFYING_RADIUS);
  const eta = (easting - FALSE_EASTING) / (K0 * RECTIFYING_RADIUS);
  let xi0 = xi;
  let eta0 = eta;
  BETA.forEach((b, i) => {
    const j = 2 * (i + 1);
    xi0 -= b * Math.sin(j * xi) * Math.cosh(j * eta);
    eta0 -= b * Math.cos(j * xi) * Math.sinh(j * eta);
  });
  const conformal = Math.asin(Math.sin(xi0) / Math.cosh(eta0));
  const target = Math.asinh(Math.tan(conformal));
  let phi = conformal;
  for (let i = 0; i < 6; i++) {
    const s = Math.sin(phi);
    phi = Math.asin(Math.tanh(target + E * Math.atanh(E * s)));
  }
  const lambda = CENTRAL_MERIDIAN + Math.atan2(Math.sinh(eta0), Math.cos(xi0));
  return { lon: (lambda * 180) / Math.PI, lat: (phi * 180) / Math.PI };
}

export function toLocal(origin: MapOrigin, lon: number, lat: number): { x: number; z: number } {
  const u = lonLatToUtm(lon, lat);
  return { x: u.easting - origin.easting, z: -(u.northing - origin.northing) };
}

export function toWgs84(origin: MapOrigin, x: number, z: number): { lon: number; lat: number } {
  return utmToLonLat(x + origin.easting, origin.northing - z);
}
