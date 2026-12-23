import RAPIER from "@dimforge/rapier3d-compat";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameSession, SessionOptions } from "@/game/core/GameSession";
import { RoadGraph } from "@/game/geo/roadGraph";
import { roadside } from "@/game/progress/roadside";
import { LaneNet } from "@/game/traffic/LaneNet";
import { graphFile, manifest } from "./realMap";
import { addTrip, readLedger } from "@/game/jobs/ledger";
import { balance, purchase, readWallet, rememberDelivery } from "@/game/progress/wallet";
import { Garage } from "@/game/vehicle/Garage";
import { FIXED_DT } from "@/game/vehicle/config";
import { createTestTrack } from "./physicsHarness";

describe("belanja hasil narik", () => {
  const storage = new Map<string, string>();
  const key = "surabaya-drive:garasi";
  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("memakai seluruh hasil lama, termasuk tip, tanpa mengubah catatan narik", () => {
    const old = { trips: 8, earned: 205_000, stars: 36 };
    storage.set("surabaya-drive:narik", JSON.stringify(old));
    expect(balance(readWallet())).toBe(old.earned);
    expect(purchase("green")?.paint).toBe("green");
    purchase("motor");
    purchase("blue");
    expect(balance(readWallet())).toBe(5_000);
    expect(readLedger()).toEqual(old);
    addTrip(32_500, 4);
    expect(balance(readWallet())).toBe(37_500);
  });

  it("tidak mengizinkan saldo minus atau pengantaran kendaraan yang belum dibeli", () => {
    addTrip(49_999, 5);
    expect(purchase("red")).toBeNull();
    expect(purchase("motor")).toBeNull();
    expect(rememberDelivery("mpv")).toBe(false);
    expect(storage.has(key)).toBe(false);
    expect(balance(readWallet())).toBe(49_999);
  });

  it("pembelian berulang dan penggantian cat gratis meski saldo sudah nol", () => {
    addTrip(200_000, 5);
    purchase("red");
    purchase("motor");
    expect(purchase("motor")).not.toBeNull();
    expect(purchase("green")?.paint).toBe("green");
    expect(purchase("red")?.paint).toBe("red");
    expect(rememberDelivery("motor")).toBe(true);
    expect(readWallet()).toEqual({ paid: { green: 0, red: 50_000, motor: 150_000 }, paint: "red", delivered: "motor" });
    expect(balance(readWallet())).toBe(0);
  });

  it("mengabaikan data rusak dan tetap menghitung harga saat pembelian", () => {
    addTrip(180_000, 5);
    for (const raw of ["{", "null", "[]", '{"paid":null}', '{"paint":"red","paid":{"red":-1,"motor":"gratis"}}']) {
      storage.set(key, raw);
      expect(readWallet()).toEqual({ paid: { green: 0 }, paint: "green", delivered: null });
      expect(balance(readWallet())).toBe(180_000);
    }
    storage.set(key, JSON.stringify({ paid: { motor: 125_000, bus: 900_000 }, paint: "orange", delivered: "pickup" }));
    expect(readWallet()).toEqual({ paid: { green: 0, motor: 125_000 }, paint: "green", delivered: null });
    expect(balance(readWallet())).toBe(55_000);
  });

  it("menolak transaksi bila browser gagal menyimpan", () => {
    addTrip(300_000, 5);
    localStorage.setItem = () => { throw new Error("penuh"); };
    expect(purchase("pickup")).toBeNull();
    expect(balance(readWallet())).toBe(300_000);
    vi.stubGlobal("localStorage", undefined);
    expect(balance(readWallet())).toBe(0);
  });
});

it("hanya pinjaman yang dikembalikan saat jauh atau mengulang dari Tunjungan", async () => {
  const { world, car } = await createTestTrack();
  const garage = new Garage(RAPIER, world);
  const motor = garage.owned("motor");
  motor.sim.place(10, 0, 0, 1);
  const loan = garage.borrow("motor", car.current, 0, 0);
  garage.beforeStep(FIXED_DT, 500, 0);
  expect(garage.rides).toEqual([garage.own, motor]);
  expect(loan.sim.body.isValid()).toBe(false);
  garage.active = garage.borrow("mpv", car.current, 0, 0.5);
  garage.reset();
  expect(garage.active).toBe(garage.own);
  expect(garage.owned("motor")).toBe(motor);
  expect(motor.sim.body.isValid()).toBe(true);
  expect(garage.rides).toHaveLength(2);
  garage.dispose();
  car.dispose();
  world.free();
});

it("melewati warga, kendaraan, dan tembok di tepi Tunjungan serta menolak area yang belum siap", async () => {
  const track = await createTestTrack();
  const graph = new RoadGraph(graphFile);
  const net = new LaneNet(graph, graphFile, manifest.boundary);
  const citizens: { x: number; z: number }[] = [];
  const parked: { kind: string; current: { x: number; z: number } }[] = [];
  const session = {
    graph, viewer: { ...manifest.spawn, view: 0 },
    traffic: { net, parked, movers: [] }, garage: { rides: [] },
    player: { driving: true, ground: () => 0 }, people: { list: citizens },
  } as unknown as GameSession;
  let ready = true;
  const options = {
    world: track.world, rapier: RAPIER, map: { manifest }, streamer: { solid: () => ready },
  } as unknown as SessionOptions;
  const find = () => roadside(session, options, "motor");
  const first = find()!;
  const hit = graph.nearest(first.x, first.z)!;
  expect(hit.distance).toBeGreaterThan(hit.edge.width / 2);
  citizens.push(first);
  const second = find()!;
  expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(2);
  parked.push({ kind: "mpv", current: second });
  const third = find()!;
  expect(Math.hypot(second.x - third.x, second.z - third.z)).toBeGreaterThan(3);
  // Tiang tepat di depan ruang parkir, di luar ukuran motor.
  track.addBox("wall", third.x + 3 * third.dx, 1, third.z + 3 * third.dz, 0.2, 1, 0.2);
  track.world.step();
  const fourth = find()!;
  expect(Math.hypot(third.x - fourth.x, third.z - fourth.z)).toBeGreaterThan(1);
  ready = false;
  expect(find()).toBeNull();
  track.car.dispose();
  track.world.free();
});
