import { describe, expect, it } from "vitest";
import { Environment } from "@/game/env/Environment";
import { Flock, GROUND_BIRDS, SKY_BIRDS } from "@/game/view/Ambience";
import { RAISED_Y } from "@/game/world/layers";

const seeded = () => {
  let s = 11;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const tree = { x: 25, z: 0, scale: 1, type: 0 };
/** Aspal di sebelah barat pohon, tepinya di x = 24. */
const offRoad = (x: number) => ({ gap: x - 24, dx: 1, dz: 0 });

describe("merpati", () => {
  const settle = () => {
    const flock = new Flock(seeded());
    for (let i = 0; i < 240 && flock.state !== "rest"; i++) flock.update(1 / 60, { x: 0, z: 0 }, () => [tree], offRoad);
    return flock;
  };
  it("mendarat di trotoar, bukan di aspal", () => {
    const flock = settle();
    expect(flock.state).toBe("rest");
    const ground = flock.birds.slice(SKY_BIRDS);
    expect(ground).toHaveLength(GROUND_BIRDS);
    for (const b of ground) {
      expect(b.y).toBe(RAISED_Y);
      expect(b.x).toBeGreaterThan(24);
    }
  });
  it("terbang menjauh bila didekati", () => {
    const flock = settle();
    for (let i = 0; i < 120; i++) flock.update(1 / 60, { x: 22, z: 0 }, () => [], offRoad);
    expect(flock.state).toBe("flee");
    for (const b of flock.birds.slice(SKY_BIRDS)) {
      expect(b.y).toBeGreaterThan(3);
      expect(Math.hypot(b.x - 22, b.z)).toBeGreaterThan(6);
    }
  });
});

describe("genangan", () => {
  it("bertahan lebih lama daripada aspal yang basah", () => {
    const env = new Environment(false, () => 0);
    env.choose("noon", "rain");
    expect(env.pools).toBe(env.wet);
    env.weather = { ...env.weather, rain: 0 };
    for (let i = 0; i < 200 * 10; i++) env.update(0.1);
    expect(env.wet).toBe(0);
    expect(env.pools).toBeGreaterThan(0.3);
    for (let i = 0; i < 500 * 10; i++) env.update(0.1);
    expect(env.pools).toBe(0);
  });
});
