import type { GameSession, SessionOptions } from "../core/GameSession";
import { distanceToBoundary } from "../core/boundary";
import { BLOCK_RAY_GROUPS } from "../core/collisionGroups";
import type { RoadPose } from "../geo/roadGraph";
import { FLEET, type FleetKind } from "../traffic/fleet";
import { SPECS, type VehicleKind } from "../vehicle/config";
import { yawQuaternion } from "../vehicle/VehicleSim";

type Point = { x: number; z: number };
const RANGE = 40;
/** Sisakan jalan keluar agar pemain bisa maju dan membelok ke aspal. */
const EXIT = 4;
const DIRECTIONS = ["depan", "kiri depan", "kiri", "kiri belakang", "belakang", "kanan belakang", "kanan", "kanan depan"];

/** Cari ruang di luar lajur terluar. Lintasan lajur sudah dipotong di simpang. */
export function roadside(session: GameSession, options: SessionOptions, kind: VehicleKind) {
  const { viewer, traffic, garage, player, people, graph } = session;
  if (!traffic) return null;
  const { rapier, world, streamer, map } = options;
  const { w, l, h } = SPECS[kind].size;
  const candidates: (RoadPose & { distance: number })[] = [];
  for (const lane of traffic.net.lanes) {
    const { link, index, path, offset } = lane;
    const { edge } = link;
    const sides = [];
    if (index === 0) sides.push(1);
    if (edge.oneway && index === link.lanes.length - 1) sides.push(-1);
    if (!edge.core || !sides.length) continue;
    const near = path.project(viewer.x, viewer.z);
    if (near.distance > RANGE) continue;
    for (const side of sides) {
      const shift = side * (edge.width / 2 + w / 2 + 0.15) - offset;
      const margin = l / 2 + 1;
      for (let s = Math.max(margin, near.s - RANGE); s <= Math.min(path.length - margin, near.s + RANGE); s += 1) {
        const p = path.at(s, { x: 0, z: 0, dx: 0, dz: 0 });
        const x = p.x + p.dz * shift;
        const z = p.z - p.dx * shift;
        const distance = Math.hypot(x - viewer.x, z - viewer.z);
        if (distance <= RANGE) candidates.push({ x, z, dx: p.dx, dz: p.dz, distance });
      }
    }
  }

  // Sebagian kendaraan warga belum punya collider dan warga berjalan tanpa collider.
  const obstacles: (Point & { radius: number })[] = [];
  const add = (at: Point, kind: FleetKind) => {
    const { size } = FLEET[kind];
    obstacles.push({ x: at.x, z: at.z, radius: Math.hypot(size.w, size.l) / 2 + Math.abs(size.z) });
  };
  for (const ride of garage.rides) {
    if (ride.seed !== null || ride.sim.spec.kind !== kind) add(ride.sim.current, ride.sim.spec.kind);
  }
  for (const actor of [...traffic.parked, ...traffic.movers]) add(actor.current, actor.kind);
  for (const c of people.list) obstacles.push({ x: c.x, z: c.z, radius: 0.5 });
  if (!player.driving) obstacles.push({ ...player.walker.current, radius: 0.8 });

  const radius = Math.hypot(w, l) / 2 + 0.5;
  const shape = new rapier.Cuboid(w / 2 + 0.4, h / 2, (l + EXIT) / 2 + 0.4);
  for (const p of candidates.sort((a, b) => a.distance - b.distance)) {
    const { x, z, dx, dz } = p;
    if (!streamer.solid(x, z) || distanceToBoundary(map.manifest.boundary, x, z) < l) continue;
    const blocked = obstacles.some((o) => {
      const along = Math.max(0, Math.min(EXIT, (o.x - x) * dx + (o.z - z) * dz));
      return Math.hypot(o.x - x - dx * along, o.z - z - dz * along) < o.radius + radius;
    });
    if (blocked) continue;
    // Hindari badan jalan lain, juga saat lajur berbelok.
    if ([-l / 2, 0, l / 2].some((s) => {
      const hit = graph.nearest(x + dx * s, z + dz * s, 20);
      return hit && hit.distance < hit.edge.width / 2 + w / 2;
    })) continue;
    const y = player.ground(x, z, 2);
    const center = { x: x + dx * EXIT / 2, y: y + h / 2, z: z + dz * EXIT / 2 };
    if (!world.intersectionWithShape(center, yawQuaternion(dx, dz), shape, undefined, BLOCK_RAY_GROUPS)) {
      const angle = Math.atan2(x - viewer.x, z - viewer.z) - viewer.view;
      const sector = Math.round(angle / (Math.PI / 4));
      return { ...p, y, direction: DIRECTIONS[((sector % 8) + 8) % 8] };
    }
  }
  return null;
}
