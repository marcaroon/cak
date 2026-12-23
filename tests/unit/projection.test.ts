import { describe, expect, it } from "vitest";
import { lonLatToUtm, toLocal, toWgs84, utmToLonLat } from "@/game/geo/projection";
import reference from "./utm-reference.json";

const ORIGIN = { easting: 691787, northing: 9197584 };

describe("proyeksi UTM 49S", () => {
  it("sama dengan pyproj dalam 1 mm di seluruh Surabaya", () => {
    for (const [lon, lat, e, n] of reference as number[][]) {
      const u = lonLatToUtm(lon, lat);
      expect(Math.hypot(u.easting - e, u.northing - n)).toBeLessThan(0.001);
    }
  });

  it("pergi-pulang di bawah 1 mm", () => {
    for (const [lon, lat, e, n] of reference as number[][]) {
      const back = utmToLonLat(e, n);
      expect(Math.abs(back.lon - lon) * 111_000).toBeLessThan(0.001);
      expect(Math.abs(back.lat - lat) * 111_000).toBeLessThan(0.001);
    }
  });

  it("utara adalah -Z dan timur adalah +X", () => {
    const o = toWgs84(ORIGIN, 0, 0);
    expect(toLocal(ORIGIN, o.lon, o.lat + 0.001).z).toBeLessThan(-100);
    expect(toLocal(ORIGIN, o.lon + 0.001, o.lat).x).toBeGreaterThan(100);
  });
});
