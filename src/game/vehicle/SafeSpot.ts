import type { RoadGraph, RoadPose } from "../geo/roadGraph";
import type { VehicleSim } from "./VehicleSim";

const INTERVAL = 0.5;

/** Mengingat pose terakhir saat mobil tegak dan berada di badan jalan. */
export class SafeSpot {
  private pose: RoadPose;
  private wait = 0;

  constructor(private readonly graph: RoadGraph, initial: RoadPose) {
    this.pose = initial;
  }

  reset(pose: RoadPose): void {
    this.pose = pose;
    this.wait = 0;
  }

  update(dt: number, car: VehicleSim): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = INTERVAL;
    if (car.upright < 0.9 || !car.wheels.every((w) => w.grounded)) return;
    const { x, z, qx, qy, qz, qw } = car.current;
    const dx = 2 * (qx * qz + qw * qy);
    const dz = 1 - 2 * (qx * qx + qy * qy);
    const hit = this.graph.nearest(x, z, 15, (e) => e.core && !e.roadClass.startsWith("service"), { dx, dz });
    if (hit && hit.distance < hit.edge.width / 2) this.pose = { x, z, dx, dz };
  }

  /** Pose di lajur kiri terdekat dari titik aman terakhir. */
  recover(): RoadPose {
    return this.graph.poseOnRoad(this.pose.x, this.pose.z, this.pose) ?? this.pose;
  }
}
