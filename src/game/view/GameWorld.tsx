"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { GROUND_GROUPS } from "../core/collisionGroups";
import { ASSET_PARTS, loadModel, type GameAssets } from "../core/assets";
import { AdaptiveResolution, FrameStats } from "../core/frameStats";
import { GameSession } from "../core/GameSession";
import { followLiveWeather } from "../env/liveWeather";
import { Autopilot } from "../modes/Autopilot";
import { disposePerson } from "../people/models";
import { useGame, type GameMode } from "@/stores/gameStore";
import { useSettings } from "@/stores/settingsStore";
import { FLEET, RARE, type FleetKind } from "../traffic/fleet";
import type { Ride } from "../vehicle/Garage";
import { lampsOut } from "../vehicle/Damage";
import { rideHeight, SPECS, VEHICLE, type VehicleKind } from "../vehicle/config";
import { BoundaryWalls } from "../world/BoundaryWalls";
import { ChunkStreamer } from "../world/ChunkStreamer";
import { START_RADIUS } from "../world/chunkPlan";
import { CityLight } from "../world/CityLight";
import { createDistantSkyline } from "../world/distantSkyline";
import { Landmarks } from "../world/Landmarks";
import { createWorldMaterials } from "../world/materials";
import { createPropGeometries } from "../world/propGeometry";
import { QUALITY, resolution } from "../world/quality";
import { Visibility } from "../world/Visibility";
import { CarModel } from "./CarModel";
import { STAFF } from "../people/workplaces";
import { CarryView } from "./CarryView";
import { CrowdView } from "./CrowdView";
import { Daylight } from "./Daylight";
import { Ambience } from "./Ambience";
import { Debris } from "./Debris";
import { FleetView, fleetParts } from "./FleetView";
import { FootShadows } from "./FootShadows";
import { CourtView } from "./CourtView";
import { HeldView } from "./HeldView";
import { JobView } from "./JobView";
import { takePhoto } from "./takePhoto";
import { OWN_PAINT, paintOf } from "./paints";
import { PlayerView } from "./PlayerView";
import { PhoneView } from "./PhoneView";
import { RiderView } from "./RiderView";
import { RouteView } from "./RouteView";
import { Showroom } from "./Showroom";
import { SignalView } from "./SignalView";
import { SkidMarks } from "./SkidMarks";

/** Urutan unduh model detail: yang paling sering terparkir lebih dulu. */
const BORROWABLE: VehicleKind[] = ["motor", "mpv", "bebek", "citycar", "suv", "sedan", "angkot", "pickup", "boxtruck", "bus"];

interface Runtime {
  session: GameSession;
  update(delta: number): void;
  dispose(): void;
}

export function GameWorld({ assets, mode, onReady }: { assets: GameAssets; mode: GameMode; onReady: (session: GameSession | null) => void }) {
  const three = useThree();
  const physics = useRapier();
  const runtime = useRef<Runtime | null>(null);
  const deps = useRef({ three, physics, assets, mode, onReady });

  useEffect(() => {
    const { three, physics, assets, mode, onReady } = deps.current;
    const { gl, scene, camera, setDpr } = three;
    const { rapier, world, step } = physics;
    const { manifest } = assets.map;

    const root = new THREE.Group();
    scene.add(root);
    const city = new CityLight();
    root.add(city.group);

    const streets = [...new Set([...assets.map.graph.edges.filter((e) => !e.c.startsWith("service")).map((e) => assets.map.graph.names[e.n]), ...(manifest.parks ?? [])])].filter(Boolean);
    const materials = createWorldMaterials(streets, Math.min(8, gl.capabilities.getMaxAnisotropy()), city, useSettings.getState().quality !== "low");
    let painted = false;
    materials.ready.then(() => (painted = true), (error: unknown) => {
      if (!closed) useGame.setState({ phase: "error", error: `Tekstur kota gagal dibuat: ${error instanceof Error ? error.message : error}` });
    });
    const props = createPropGeometries();

    // Satu lantai besar menjamin mobil tidak pernah jatuh ke ruang kosong.
    const floor = world.createCollider(rapier.ColliderDesc.cuboid(4000, 1, 4000).setTranslation(0, -1, 0).setCollisionGroups(GROUND_GROUPS).setFriction(0.6));
    const boundary = new BoundaryWalls(rapier, world, manifest, materials.facade);
    root.add(boundary.group);

    const landmarks = new Landmarks(assets, manifest, city, materials.noise);
    root.add(landmarks.group, createDistantSkyline(manifest.skyline, materials.facade));

    const streamer = new ChunkStreamer({ rapier, world, manifest, baseUrl: assets.map.baseUrl, materials, props, shade: city.shade, viewDistance: QUALITY[useSettings.getState().quality].viewDistance });
    root.add(streamer.group);
    const session = new GameSession({ rapier, world, stepWorld: step, map: assets.map, streamer, mode, places: landmarks.places });
    session.surface = gl.domElement;
    const daylight = new Daylight(gl, scene, session.env, city);
    root.add(daylight.group);
    const offWeather = followLiveWeather(session.env, (report) => useGame.setState({ weatherSource: report.source }));
    const offSurface = session.input.watchSurface(gl.domElement, () => !session.player.driving && useGame.getState().phase === "driving" && !useGame.getState().mapOpen);
    const models = new Map<VehicleKind, THREE.Object3D>([["hatchback", assets.car]]);
    const cars = new Map<number, CarModel>();
    const understudies: CarModel[] = [];
    const carOf = (ride: Ride) => {
      let model = cars.get(ride.id);
      if (!model) {
        const { kind } = ride.sim.spec;
        model = new CarModel(models.get(kind)!, ride.sim.spec, ride.seed === null ? session.paint : paintOf(kind, ride.seed));
        cars.set(ride.id, model);
        city.apply(model.root);
        if (model.helmet) city.apply(model.helmet);
        root.add(model.root);
      }
      if (ride.seed === null) model.setPaint(session.paint);
      return model;
    };
    const signals = new SignalView(session.signals, session.graph);
    city.apply(signals.group);
    let fleet: FleetView | null = null;
    let closed = false;
    const ghostMaterial = new THREE.MeshStandardMaterial({ color: "#d8fff0", emissive: "#5fd6a8", emissiveIntensity: 0.35, transparent: true, opacity: 0.32, roughness: 0.4, depthWrite: false });
    const ghost = new CarModel(assets.car, VEHICLE, OWN_PAINT, ghostMaterial);
    const skids = new SkidMarks();
    const debris = new Debris(city);
    const ambience = new Ambience(city);
    const offRoad = (x: number, z: number) => {
      const hit = session.graph.nearest(x, z, 30);
      if (!hit) return null;
      const d = Math.max(0.1, Math.hypot(x - hit.x, z - hit.z));
      return { gap: hit.distance - hit.edge.width / 2, dx: (x - hit.x) / d, dz: (z - hit.z) / d };
    };
    /** Kendaraan warga dan milik pemain, dilihat dari knalpotnya. */
    const breathe = (dt: number) => {
      const { viewer, env, player: walker, car, pose, traffic } = session;
      const tail = (kind: FleetKind, x: number, y: number, z: number, yaw: number, speed: number) => ({ kind, x, y, z, yaw, speed, size: FLEET[kind].size });
      ambience.update(dt, {
        camera: camera.position, viewer, sky: daylight.look.horizon, night: env.night, wet: env.wet, rain: env.sky.rain, wind: env.weather.wind,
        traffic: (traffic?.movers ?? []).map((a) => tail(a.kind, a.current.x, a.current.y, a.current.z, a.yaw, a.speed)),
        car: walker.driving ? { pipe: tail(car.spec.kind, pose.x, pose.y - rideHeight(car.spec), pose.z, viewer.yaw, car.speed), throttle: car.throttle, wheels: car.wheels } : null,
        trees: (reach) => streamer.treesNear(viewer.x, viewer.z, reach),
        offRoad,
      });
    };
    const route = new RouteView(session);
    const blob = createBlobShadow();
    const player = new PlayerView(assets.wardrobe.active.model, session);
    assets.wardrobe.onChange = (model) => {
      player.changeModel(model);
      city.apply(player.rig.root);
      root.add(player.rig.root);
    };
    const held = new HeldView(session, (o) => city.apply(o));
    player.hands = (rig, dt) => held.update(rig, dt);
    const court = new CourtView((o) => city.apply(o));
    root.add(held.group, court.group);
    const showroom = (session.showroom = new Showroom(session, root, city, rapier, world));
    assets.wardrobe.onFit = (model) => showroom.person(model);
    const crowd = new CrowdView(session, assets.motions, new PhoneView(16, (m) => city.apply(m)), new CarryView(24, (m) => city.apply(m)));
    const riders = new RiderView(crowd, (m) => city.apply(m));
    const jobs = new JobView(session, crowd);
    city.apply(jobs.props);
    const feet = new FootShadows(3 + Math.max(...Object.values(QUALITY).map((q) => q.citizens + Math.round(q.keepers * (1 + STAFF)))));
    city.apply(player.rig.root);
    crowd.prepare = (person) => city.apply(person);
    root.add(signals.group, ghost.root, skids.mesh, debris.group, ambience.group, route.group, blob.mesh, player.rig.root, crowd.group, riders.group, feet.mesh, jobs.group);

    /**
     * Gladi bersih: shader disusun tanpa menghentikan permainan, lalu objeknya
     * digambar sekali tepat sebelum gambar sungguhan menimpanya. Tanpa ini,
     * kemunculan pertama warga atau kendaraan menahan layar lebih dari 100 ms.
     */
    const stage: { object: THREE.Object3D; done: () => void }[] = [];
    const compile = (object: THREE.Object3D) => gl.compileAsync(object, camera, scene);
    /**
     * Kota disembunyikan sampai semua shadernya siap. Bila ikut digambar selama
     * memuat, tiap shader ditunggu satu per satu dan halaman berhenti sekitar
     * empat detik; disusun sekaligus, driver mengerjakannya bersamaan.
     */
    root.visible = false;
    let warmth: "cold" | "warming" | "warm" = "cold";
    const warmUp = () => {
      if (warmth !== "cold") return;
      warmth = "warming";
      void compile(scene).catch(() => {}).then(() => (warmth = "warm"));
    };
    const rehearse = async (object: THREE.Object3D) => {
      await compile(object);
      if (!closed) await new Promise<void>((done) => stage.push({ object, done }));
    };
    const drawRehearsal = () => {
      if (warmth !== "warm") return;
      const next = stage.shift();
      if (!next) return;
      const { object, done } = next;
      const before: [THREE.Object3D, boolean, boolean, boolean][] = [];
      const show = (o: THREE.Object3D, visible: boolean) => {
        before.push([o, o.visible, o.frustumCulled, o.castShadow]);
        o.visible = visible;
        o.frustumCulled = false;
        // Bayangan punya shader sendiri, dan banyak benda baru menebarnya setelah dekat.
        const { material } = o as THREE.Mesh;
        if (material instanceof THREE.MeshStandardMaterial && !material.transparent) o.castShadow = true;
      };
      const guest = object.parent === null && object !== scene;
      if (guest) root.add(object);
      if (object !== scene) for (const o of [streamer.group, boundary.group]) show(o, false);
      show(root, true);
      object.traverse((o) => show(o, true));
      gl.render(scene, camera);
      for (const [o, visible, culled, cast] of before.reverse()) [o.visible, o.frustumCulled, o.castShadow] = [visible, culled, cast];
      if (guest) root.remove(object);
      done();
    };
    crowd.rehearse = rehearse;

    const view = new Visibility();
    let adaptive = new AdaptiveResolution(1);
    const applyQuality = () => {
      const q = QUALITY[useSettings.getState().quality];
      streamer.viewDistance = q.viewDistance;
      session.citizens = q.citizens;
      session.keepers = q.keepers;
      crowd.shadows = riders.shadows = q.shadowMap > 0;
      if (fleet) {
        fleet.shadows = q.shadowMap > 0;
        session.openStreets(q.traffic, q.parking);
      }
      daylight.applyQuality(q);
      const cam = camera as THREE.PerspectiveCamera;
      cam.near = 0.25;
      // Menara di seberang kota tetap terlihat, lihat distantSkyline.ts.
      cam.far = 2600;
      cam.updateProjectionMatrix();
      blob.mesh.material.uniforms.uStrength.value = q.shadowMap ? 0.55 : 0.85;
      const { dpr, min } = resolution(q);
      adaptive = new AdaptiveResolution(min);
      setDpr(dpr);
    };
    applyQuality();
    const applyShake = () => (session.camera.shake = useSettings.getState().shake ? 1 : 0);
    applyShake();
    /** Selesai begitu kota di sekitar titik awal tersusun. Yang tidak wajib menunggunya, supaya tidak berebut jaringan. */
    let cityReady = () => {};
    const nearCity = new Promise<void>((done) => (cityReady = done));
    // Bila armada terlambat, jalan terisi sesudah permainan mulai.
    const loadFleet = async () => {
      await nearCity;
      const loaded = await Promise.all(["traffic", "bikes", "riders"].map((name) => loadModel(`vehicles/${name}`)));
      if (closed) return;
      fleet = new FleetView(fleetParts(...loaded), Math.min(8, gl.capabilities.getMaxAnisotropy()));
      const { traffic } = session;
      if (traffic) traffic.has = (kind) => !RARE.has(kind) && fleet!.has(kind);
      city.apply(fleet.group);
      await rehearse(fleet.group);
      if (closed) return;
      root.add(fleet.group);
      applyQuality();
    };
    /** Jenis yang jarang lewat menyusul sesudah permainan mulai; shadernya sama dengan yang sudah ada. */
    const loadRare = async () => {
      const more = await Promise.all(["traffic", "bikes", "riders"].map((name) => loadModel(`vehicles/${name}-rare`)));
      if (closed || !fleet || !session.traffic) return;
      fleet.add(fleetParts(...more));
      city.apply(fleet.group);
      session.traffic.has = (kind) => fleet!.has(kind);
    };
    const loadBorrowable = async () => {
      for (const kind of BORROWABLE) {
        const model = await loadModel(`vehicles/${kind}`).catch(() => null);
        if (closed) return;
        if (!model) {
          useGame.setState((s) => ({ garageModels: { ...s.garageModels, [kind]: "failed" } }));
          continue;
        }
        // Disimpan selama permainan: shader ikut terhapus bila materialnya dibuang.
        const understudy = new CarModel(model, SPECS[kind], paintOf(kind, 0));
        understudies.push(understudy);
        city.apply(understudy.root);
        if (understudy.helmet) city.apply(understudy.helmet);
        await rehearse(understudy.root);
        if (closed) return;
        models.set(kind, model);
        if (kind === "motor") riders.wear(model.getObjectByName("Helmet"));
        session.modelReady(kind);
      }
    };
    /** Tempat khas jauh dari titik awal, dan menaranya sudah tampak sebagai siluet, jadi tidak ditunggu. */
    const loadIcons = async () => {
      await nearCity;
      // Jaringan yang putus sebentar ditunggu, tetapi berkas yang rusak tidak diunduh terus-menerus.
      for (const wait of [0, 15e3, 60e3]) {
        await new Promise((r) => setTimeout(r, wait));
        const icons = closed ? null : await loadModel("khas").catch(() => null);
        if (closed) return;
        if (icons) return landmarks.add(icons, rehearse);
      }
      throw new Error("unduhan gagal");
    };
    void loadIcons().catch((error: unknown) => console.warn("Tempat khas tidak dimuat:", error));
    // Benda di tangan dan lapangan disusun shadernya sejak awal supaya kemunculannya tidak menahan layar.
    const rehearseHands = () => Promise.all([rehearse(held.group), rehearse(court.group)]);
    const fleetReady = session.traffic ? loadFleet().catch((error: unknown) => console.warn("Lalu lintas tidak dimuat:", error)) : Promise.resolve();
    const offSettings = useSettings.subscribe((now, before) => {
      if (now.quality !== before.quality) applyQuality();
      if (now.shake !== before.shake) applyShake();
      if (now.time !== before.time || now.weather !== before.weather) session.syncEnvironment();
      if (now.volume !== before.volume || now.muted !== before.muted) session.syncAudio();
    });

    /** Lampu semua kendaraan dan lampu lalu lintas di sekitar pemain, lalu peta cahayanya. */
    let lights = -1;
    const lightStreets = () => {
      const { viewer, garage, env } = session;
      if (lights !== streamer.version) {
        lights = streamer.version;
        city.setFixed(streamer.fixedLights());
      }
      const near = (x: number, z: number) => Math.abs(x - viewer.x) < 230 && Math.abs(z - viewer.z) < 230;
      if (env.night < 0.01) return;
      city.begin();
      if (showroom.dressing) city.lamp(showroom.feet.x, showroom.feet.z, 3.2, 1.6);
      for (const ride of garage.rides) {
        const mine = ride === garage.active;
        if (!mine || session.player.walking || session.player.mode === "act") continue;
        const { x, y, z } = session.pose;
        const out = lampsOut(ride.sim.spec.size, ride.damage.dents);
        city.vehicle(x, y - rideHeight(ride.sim.spec), z, session.viewer.yaw, ride.sim.spec.size, ride.sim.spec.bike, ride.sim.braking, 1.45 * [1, 0.72, 0.72, 0.34][out & 3], out);
      }
      for (const a of session.traffic?.movers ?? []) {
        const { size, lamps } = FLEET[a.kind];
        if (lamps !== "none" && near(a.current.x, a.current.z)) city.vehicle(a.current.x, a.current.y, a.current.z, a.yaw, size, lamps === "single", a.braking, 1, a.dent ? lampsOut(size, [a.dent]) : 0);
      }
      signals.shine(city, near);
    };

    /** Alat uji: posisi kamera tetap untuk memeriksa sudut tertentu. */
    const photo: { from: number[] | null; to: number[] } = { from: null, to: [0, 0, 0] };
    const stats = new FrameStats();
    let clock = 0;
    let begun = false;
    let compiling = false;
    let teleports = -1;
    let fpsWait = 1;

    const waitForWorld = () => {
      const { x, z } = session.startPose;
      const { ready, total } = streamer.progress(x, z, START_RADIUS);
      useGame.setState({ loading: { done: ASSET_PARTS + ready, total: ASSET_PARTS + total, label: "Menyusun jalan dan gedung" } });
      if (streamer.failed) {
        useGame.setState({ phase: "error", error: `${streamer.failed}. Periksa koneksi, lalu coba lagi.` });
        return;
      }
      // Satu potongan kota sudah cukup untuk mengenali semua bahan.
      if (ready > 0) warmUp();
      if (ready < total) return;
      cityReady();
      if (!painted || compiling) return;
      compiling = true;
      useGame.setState({ loading: { done: ASSET_PARTS + total, total: ASSET_PARTS + total, label: "Menghangatkan mesin" } });
      void rehearse(scene).catch(() => {}).then(() => {
        if (closed) return;
        begun = true;
        streamer.loading = false;
        root.visible = true;
        session.begin();
        onReady(session);
        // Warga menyusul di latar; permainan tetap jalan bila unduhannya gagal.
        void fleetReady
          .then(rehearseHands)
          .then(() => crowd.load())
          .catch((error: unknown) => console.warn("Warga tidak dimuat:", error))
          .then(() => loadRare())
          .catch((error: unknown) => console.warn("Kendaraan langka tidak dimuat:", error))
          .then(() => (session.traffic ? loadBorrowable() : undefined))
          .catch((error: unknown) => console.warn("Kendaraan pinjaman tidak dimuat:", error));
      });
    };

    runtime.current = {
      session,
      update(delta) {
        const phase = useGame.getState().phase;
        if (phase === "error") return;
        clock += delta;
        if (phase !== "paused") materials.time.value = city.uniforms.uClock.value = clock;
        // Sebelum frame permainan, supaya kamera menyetir selalu menang begitu permainan lanjut.
        const staged = showroom.update(delta, camera as THREE.PerspectiveCamera);
        session.frame(delta, camera as THREE.PerspectiveCamera);
        if (photo.from) {
          camera.position.fromArray(photo.from);
          camera.lookAt(photo.to[0], photo.to[1], photo.to[2]);
        }
        const { pose, viewer } = session;
        view.begin(camera as THREE.PerspectiveCamera);
        const { shadowRange } = QUALITY[useSettings.getState().quality];
        streamer.cull(view, viewer.x, viewer.z, shadowRange && shadowRange * 2);
        landmarks.cull(view, viewer.x, viewer.z, shadowRange);
        const paused = phase === "paused" || useGame.getState().mapOpen;
        daylight.update(paused ? 0 : Math.min(delta, 0.1), camera.position, viewer);
        const { night } = session.env;
        lightStreets();
        city.render(gl, viewer.x, viewer.z, viewer.view, daylight.look.clarity);
        const { active, rides } = session.garage;
        for (const [id, model] of cars) {
          if (rides.some((r) => r.id === id)) continue;
          model.dispose();
          cars.delete(id);
        }
        for (const ride of rides) {
          const model = carOf(ride);
          const mine = ride === active;
          const at = mine ? pose : ride.sim.current;
          const { size } = ride.sim.spec;
          // Kendaraan dekat tetap bisa membayangi jalan di dalam layar.
          model.root.visible = mine || Math.hypot(at.x - viewer.x, at.z - viewer.z) <= shadowRange + size.l
            || view.disc(at.x, at.z, size.l / 2 + 0.6, at.y + size.h + 0.6);
          if (!model.root.visible) continue;
          model.setPose(at, ride.sim.lean);
          model.setDamage(ride.damage);
          model.setDoor(mine ? session.player.door : 0);
          model.setHelm(ride.sim.steer);
          model.setWheels(ride.sim.wheels, delta);
          model.setLights(mine && !session.player.walking && session.player.mode !== "act" ? night : 0);
          model.setBrake(mine && !session.player.driving ? false : ride.sim.braking);
        }
        const car = carOf(active);
        const moving = paused ? 0 : delta;
        held.begin();
        player.update(moving, session, car);
        held.end();
        court.update(session, view);
        const { phone } = session.acts;
        // Lensa kamera belakang berada di depan wajah; badan pemain tidak ikut terpotret.
        player.visible = !showroom.dressing && !(phone.screen === "camera" && phone.time > 0.25);
        crowd.update(moving, camera.position, view);
        jobs.update(moving, clock, useSettings.getState().gps, car);
        feet.begin();
        for (const c of session.people.list) feet.add(c.x, c.y, c.z);
        if (showroom.dressing) feet.add(showroom.feet.x, showroom.feet.y, showroom.feet.z);
        else if (session.player.seated < 0.5 && !session.player.walker.airborne) feet.add(viewer.x, viewer.y, viewer.z);
        blob.place(pose, active.sim.spec.size, rideHeight(active.sim.spec));
        // Selama jeda gambar terakhir dipakai lagi, kecuali bila kamera menu berpindah.
        if (phase !== "paused" || staged) {
          signals.update(clock, !session.traffic);
          signals.night.value = night;
          riders.update(session.traffic, session.alpha, camera.position, session.people.list);
          fleet?.update(session.traffic!, session.alpha, camera, view, clock, (a) => riders.holds(a));
        }
        ghost.root.visible = session.ghostVisible;
        if (session.ghostVisible) ghost.setPose(session.ghostPose);
        if (teleports !== session.teleports) {
          teleports = session.teleports;
          skids.lift();
        }
        if (phase === "driving") skids.update(session.car.wheels, session.car.spec.wheel.width);
        const { blows } = session.aftermath;
        for (const blow of blows) debris.burst(blow, active.seed === null ? session.paint : paintOf(active.sim.spec.kind, active.seed), blow.actor && paintOf(blow.actor.kind, blow.actor.seed));
        blows.length = 0;
        debris.update(moving, daylight.look.horizon);
        breathe(moving);
        boundary.update(viewer.x, viewer.y + (session.player.driving ? 0 : 0.6), viewer.z);
        route.update(delta, clock, useSettings.getState().gps, phase === "driving" || phase === "countdown" || phase === "paused");
        drawRehearsal();
        if (phone.shutter && phase === "driving") {
          phone.shutter = false;
          takePhoto(gl, scene, camera, session);
        }
        if (!begun) {
          waitForWorld();
          return;
        }
        if (phase !== "driving") return;
        stats.push(delta * 1000);
        const scale = adaptive.update(delta);
        if (scale !== null) setDpr(resolution(QUALITY[useSettings.getState().quality]).dpr * scale);
        fpsWait -= delta;
        if (fpsWait <= 0) {
          fpsWait = 1;
          const s = useSettings.getState().showFps ? stats.summary() : null;
          useGame.setState({ fps: s && { median: s.medianFps, p95: s.p95Ms } });
        }
      },
      dispose() {
        closed = true;
        offSettings();
        offWeather();
        offSurface();
        onReady(null);
        session.dispose();
        streamer.dispose();
        boundary.dispose();
        world.removeCollider(floor, false);
        route.dispose();
        player.dispose();
        assets.wardrobe.onChange = assets.wardrobe.onFit = undefined;
        showroom.dispose();
        disposePerson(assets.wardrobe.active.model);
        jobs.dispose();
        held.dispose();
        court.dispose();
        riders.dispose();
        crowd.dispose();
        feet.dispose();
        skids.dispose();
        debris.dispose();
        ambience.dispose();
        for (const model of [...cars.values(), ...understudies]) model.dispose();
        fleet?.dispose();
        signals.dispose();
        ghost.dispose();
        ghostMaterial.dispose();
        blob.dispose();
        props.dispose();
        materials.dispose();
        daylight.dispose();
        city.dispose();
        scene.remove(root);
      },
    };
    if (process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("uji")) {
      const autopilot = (topSpeed?: number) => (session.autopilot = new Autopilot(session.tracker, session.car, topSpeed));
      Object.assign(window, { __surabaya: { session, streamer, ambience, landmarks, daylight, city, crowd, riders, stats, gl, scene, useGame, useSettings, photo, view, autopilot } });
    }
  }, []);

  // Harus lebih dulu daripada <Physics>, yang membebaskan dunia fisikanya di useEffect;
  // sesudah itu setiap pelepasan badan gagal dan sisa memorinya tidak pernah dibersihkan.
  useLayoutEffect(() => () => {
    runtime.current?.dispose();
    runtime.current = null;
  }, []);

  // Prioritas negatif: berjalan sebelum R3F merender, tanpa mengambil alih render.
  useFrame((_, delta) => runtime.current?.update(Math.min(delta, 0.25)), -1);
  return null;
}

function forwardOf(p: { qx: number; qy: number; qz: number; qw: number }): { x: number; z: number } {
  return { x: 2 * (p.qx * p.qz + p.qw * p.qy), z: 1 - 2 * (p.qx * p.qx + p.qy * p.qy) };
}

/** Bayangan sentuh lembut di kolong mobil. */
function createBlobShadow() {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: { uStrength: { value: 0.6 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uStrength; varying vec2 vUv;
      void main() {
        vec2 d = max(abs(vUv - 0.5) - vec2(0.24, 0.32), 0.0) / vec2(0.26, 0.18);
        gl_FragColor = vec4(0.0, 0.0, 0.0, uStrength * pow(1.0 - min(1.0, length(d)), 1.6));
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return {
    mesh,
    place(p: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }, size: { w: number; l: number }, ride: number) {
      const f = forwardOf(p);
      mesh.position.set(p.x, Math.max(0.02, p.y - ride + 0.02), p.z);
      mesh.rotation.y = Math.atan2(f.x, f.z);
      mesh.scale.set(size.w * 1.44, 1, size.l * 1.27);
      mesh.visible = p.y < ride + 0.65;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
