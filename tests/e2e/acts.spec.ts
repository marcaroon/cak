import { expect, test, type Page } from "@playwright/test";
import { FLEET, hasGuest } from "../../src/game/traffic/fleet";
import { openPlay, watchErrors } from "./helpers";

const PHOTOS = process.env.ACT_PHOTOS;
const shot = async (page: Page, name: string) => void (PHOTOS && (await page.screenshot({ path: `${PHOTOS}/${name}.png` })));
const prompts = (page: Page) => page.getByTestId("prompts");
/** Sedang duduk; nama kelasnya dipendekkan di production build, jadi dikenali dari kursinya. */
const sitting = (page: Page) => page.evaluate(() => "spot" in (window.__surabaya.session.acts.act ?? {}));
const mode = (page: Page) => page.evaluate(() => window.__surabaya.session.player.mode);
const SMALL = { viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const TOUCH = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

/** Turun dari mobil di siang hari dengan sedikit uang. */
async function walkOut(page: Page, touch = false): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("surabaya-drive:narik", JSON.stringify({ trips: 4, earned: 90_000, stars: 18 })));
  await openPlay(page);
  await page.evaluate(() => window.__surabaya.useSettings.getState().set({ time: "noon" }));
  if (touch) await page.getByTestId("touch-leave").tap();
  else await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe("foot");
}

/** Pindahkan pemain, tunggu kotanya termuat, lalu arahkan pandangan. */
async function stand(page: Page, x: number, z: number, yaw: number): Promise<void> {
  const place = () => page.evaluate(([x, z, yaw]) => {
    const { session, streamer } = window.__surabaya;
    const solid = streamer.solid(x, z);
    session.player.walker.place(x, solid ? session.player.ground(x, z, 1) : 0, z, yaw);
    session.footCamera.snap(session.player.walker.current, yaw);
    return solid;
  }, [x, z, yaw]);
  await expect.poll(place, { timeout: 30_000 }).toBe(true);
}

/** Tempat terdekat dari jenis ini di sekitar pemain: 0 kursi, 1 lapak, 2 halte. */
const spots = (page: Page, kind: number, range = 120) => page.evaluate(([kind, range]) => {
  const { session, streamer } = window.__surabaya;
  return streamer.spotsNear(session.viewer.x, session.viewer.z, range, kind);
}, [kind, range]);

/** Tunggu waktu di dalam permainan; saat mesin sibuk, jam dinding tidak bisa dipakai. */
const pass = (page: Page, seconds: number) => page.evaluate(async (steps) => {
  const { session } = window.__surabaya;
  const inner = session as unknown as { step(): void };
  const own = Object.prototype.hasOwnProperty.call(session, "step");
  const step = inner.step.bind(session);
  let n = 0;
  inner.step = () => (n++, step());
  const limit = performance.now() + 25_000;
  while (n < steps && performance.now() < limit) await new Promise((r) => requestAnimationFrame(r));
  if (!own) delete (inner as { step?: () => void }).step;
}, seconds * 60);

/** Bangku atau kursi halte terdekat yang kosong; bangku lebih dulu, karena sering sudah diduduki warga. */
const freeBench = async (page: Page) => {
  const find = () => page.evaluate(() => {
    const { session, streamer } = window.__surabaya;
    const free = streamer.spotsNear(session.viewer.x, session.viewer.z, 250, 0).filter((s) => s.a > 0.45 && !session.people.list.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 1.3));
    return free.find((s) => s.a < 0.47) ?? free[0] ?? null;
  });
  await expect.poll(find, { timeout: 20_000 }).not.toBeNull();
  return (await find())!;
};

/** Tembok terdekat yang bisa disandari, dicari melingkar dari tempat pemain. */
const findWall = async (page: Page) => {
  const wall = await page.evaluate(() => {
    const { session } = window.__surabaya;
    const { acts, viewer, player } = session;
    const inner = acts as unknown as { look(): void; wall: { x: number; z: number; yaw: number } | null; seat: unknown };
    const { x: cx, z: cz } = viewer;
    for (let r = 2; r < 45; r += 0.5) for (let a = 0; a < 24; a++) {
      const [x, z] = [cx + Math.sin(a * 0.2618) * r, cz + Math.cos(a * 0.2618) * r];
      player.walker.place(x, player.ground(x, z, 1), z, 0);
      player.walker.grounded = true;
      inner.look();
      if (inner.wall && !inner.seat && !session.placeNear()) return inner.wall;
    }
    return null;
  });
  expect(wall).not.toBeNull();
  return wall!;
};

/** Pagar atau penghalang rendah terdekat, beserta arah melangkahinya. */
const findFence = async (page: Page) => {
  const fence = await page.evaluate(() => {
    const { session: { viewer, player } } = window.__surabaya;
    const { x: cx, z: cz } = viewer;
    for (let r = 2; r < 60; r += 0.5) for (let a = 0; a < 24; a++) {
      const [x, z] = [cx + Math.sin(a * 0.2618) * r, cz + Math.cos(a * 0.2618) * r];
      for (let k = 0; k < 8; k++) {
        player.walker.place(x, player.ground(x, z, 1), z, k * 0.7854);
        const v = player.walker.overcome();
        if (v && v.top - v.from.y > 0.7) return { x, z, yaw: k * 0.7854 };
      }
    }
    return null;
  });
  expect(fence).not.toBeNull();
  return fence!;
};

const vaulting = (page: Page) => page.evaluate(() => {
  const v = window.__surabaya.session.player.walker.vault;
  return v ? v.time / v.seconds : 0;
});

/** Potret tepat saat badan di atas pagar: permainan ditahan sebentar, gambarnya tetap jalan. */
async function shotOver(page: Page, name: string): Promise<void> {
  await page.evaluate(() => {
    const { session } = window.__surabaya;
    const inner = session as unknown as { step?: () => void };
    const step = inner.step!.bind(session);
    inner.step = () => {
      const v = session.player.walker.vault;
      if (!v || v.time / v.seconds < 0.3) step();
    };
  });
  await expect.poll(() => vaulting(page), { intervals: [30] }).toBeGreaterThan(0.29);
  await shot(page, name);
  await page.evaluate(() => void delete (window.__surabaya.session as unknown as { step?: () => void }).step);
}

/** Jajanan sudah habis; selama masih dipegang, kursi di dekatnya didahulukan daripada menyapa. */
const finished = (page: Page) => expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.snack === null), { timeout: 60_000 }).toBe(true);

/** Lapak terdekat yang penjualnya sudah ada di tempat. */
const openStall = async (page: Page) => {
  const stall = async () => page.evaluate(() => {
    const { session, streamer } = window.__surabaya;
    for (const s of streamer.spotsNear(session.viewer.x, session.viewer.z, 70, 1)) if (session.people.list.some((c) => c.state === "post" && Math.hypot(c.x - s.x, c.z - s.z) < 0.7)) return s;
    return null;
  });
  const cart = (await spots(page, 1))[0];
  await stand(page, cart.x + Math.sin(cart.yaw) * 2.2, cart.z + Math.cos(cart.yaw) * 2.2, cart.yaw + Math.PI);
  await expect.poll(stall, { timeout: 45_000 }).not.toBeNull();
  return (await stall())!;
};

/** Lima meter dari ring lapangan basket, dengan bola di depan kaki. */
const courtside = async (page: Page) => {
  await stand(page, 794.56, 1100.04, 2.7965);
  await expect.poll(() => page.evaluate(() => !!window.__surabaya.session.acts.court), { timeout: 20_000 }).toBe(true);
  // Lima meter dari ring utara, menghadap ring.
  return page.evaluate(() => {
    const court = window.__surabaya.session.acts.court!;
    const [h] = court.hoops;
    const { yaw } = court.place;
    const at = { x: h.x - Math.sin(yaw) * 5, z: h.z - Math.cos(yaw) * 5, yaw };
    court.release({ x: at.x + Math.sin(yaw) * 0.6, y: court.floor + 0.2, z: at.z + Math.cos(yaw) * 0.6 }, { x: 0, y: 0, z: 0 });
    return at;
  });
};

/** Beberapa jari sekaligus, seperti ibu jari kiri di tongkat dan kanan di tombol. */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number; id: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  const middle = async (id: string) => {
    const box = (await page.getByTestId(id).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  return { send, middle };
}

test("duduk di bangku, bersandar, dan jongkok", async ({ page }) => {
  const errors = watchErrors(page);
  await walkOut(page);
  const bench = await freeBench(page);
  await stand(page, bench.x + Math.sin(bench.yaw) * 1.2, bench.z + Math.cos(bench.yaw) * 1.2, bench.yaw + 2.4);
  await expect(prompts(page)).toContainText("Duduk");
  await page.keyboard.press("KeyE");
  await expect(prompts(page)).toContainText("Berdiri", { timeout: 15_000 });
  expect(await sitting(page)).toBe(true);
  await pass(page, 0.7);
  await page.evaluate((yaw) => Object.assign(window.__surabaya.session.footCamera, { yaw: yaw + 2.5 }), bench.yaw);
  await pass(page, 0.4);
  await shot(page, "duduk");
  await page.keyboard.press("KeyE");
  await expect.poll(() => mode(page), { timeout: 10_000 }).toBe("foot");

  await page.keyboard.press("KeyX");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.walker.crouched)).toBe(true);
  await pass(page, 0.7);
  await shot(page, "jongkok");
  await page.keyboard.press("KeyX");

  const wall = await findWall(page);
  await stand(page, wall.x + Math.sin(wall.yaw) * 0.7, wall.z + Math.cos(wall.yaw) * 0.7, wall.yaw + 3);
  await expect(prompts(page)).toContainText("Bersandar");
  await page.keyboard.press("KeyE");
  await expect(prompts(page)).toContainText("Berdiri", { timeout: 15_000 });
  await page.evaluate((yaw) => Object.assign(window.__surabaya.session.footCamera, { yaw: yaw + 2.4 }), wall.yaw);
  await pass(page, 0.7);
  await shot(page, "bersandar");
  await page.keyboard.down("KeyW");
  await expect.poll(() => mode(page), { timeout: 10_000 }).toBe("foot");
  await page.keyboard.up("KeyW");
  expect(errors).toEqual([]);
});

test("membeli jajan lalu memakannya, dan menyapa dengan ketus", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await walkOut(page);
  const open = await openStall(page);
  await stand(page, open.x - Math.sin(open.yaw) * 1.1, open.z - Math.cos(open.yaw) * 1.1, open.yaw);
  await expect(prompts(page)).toContainText("beli jajan");
  await expect(prompts(page)).toContainText("Ketus");
  await page.keyboard.press("KeyE");
  await expect(page.getByTestId("speech")).toContainText("Rp");
  await shot(page, "jajan-tawaran");
  await page.keyboard.press("Digit1");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.snack?.snack.name ?? null)).not.toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("surabaya-drive:garasi") ?? "{}").treats)).toBeGreaterThan(2000);
  await pass(page, 4.5);
  await page.evaluate((yaw) => Object.assign(window.__surabaya.session.footCamera, { yaw: yaw + 2.6 }), await page.evaluate(() => window.__surabaya.session.player.pose.yaw));
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.snack?.lift ?? 1), { intervals: [50], timeout: 8000 }).toBeGreaterThan(0.9);
  await shot(page, "jajan-makan");
  await finished(page);

  await expect(page.getByTestId("speech")).toHaveCount(0, { timeout: 15_000 });
  await expect(prompts(page)).toContainText("Ketus", { timeout: 15_000 });
  await page.evaluate(() => Object.assign(window.__surabaya.session.footCamera, { yaw: window.__surabaya.session.player.pose.yaw }));
  await page.keyboard.press("KeyQ");
  await expect(page.getByTestId("speech").getByRole("button")).toHaveCount(2);
  await pass(page, 0.7);
  await shot(page, "ketus");
  await page.keyboard.press("Digit2");
  await expect(page.getByTestId("speech").getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("speech").locator("p")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("melangkahi pagar rendah", async ({ page }) => {
  const errors = watchErrors(page);
  await walkOut(page);
  const fence = await findFence(page);
  await stand(page, fence.x, fence.z, fence.yaw);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("Space");
  await shotOver(page, "pagar");
  await page.keyboard.up("Space");
  await page.keyboard.up("KeyW");
  await expect.poll(() => vaulting(page)).toBe(0);
  const moved = await page.evaluate((f) => Math.hypot(window.__surabaya.session.viewer.x - f.x, window.__surabaya.session.viewer.z - f.z), fence);
  expect(moved).toBeGreaterThan(0.7);
  expect(errors).toEqual([]);
});

test("ponsel: memotret, swafoto, album, peta, dan pesanan", async ({ page }) => {
  const errors = watchErrors(page);
  await walkOut(page);
  const bench = await freeBench(page);
  await stand(page, bench.x + Math.sin(bench.yaw) * 1.1, bench.z + Math.cos(bench.yaw) * 1.1, bench.yaw + 1.5);
  await page.keyboard.press("KeyP");
  await expect(page.getByTestId("phone")).toContainText("Kamera");
  await pass(page, 0.8);
  await shot(page, "ponsel");
  await page.keyboard.press("Digit1");
  await expect(prompts(page)).toContainText("Jepret");
  await pass(page, 0.7);
  await shot(page, "kamera");
  await page.keyboard.press("KeyE");
  await expect(page.getByTestId("message")).toContainText("Tersimpan di album");
  await page.keyboard.press("KeyQ");
  await expect(prompts(page)).toContainText("Ganti gaya");
  await pass(page, 0.9);
  await shot(page, "swafoto-1");
  await page.keyboard.press("KeyF");
  await pass(page, 0.5);
  await shot(page, "swafoto-2");
  await page.keyboard.press("KeyF");
  await pass(page, 0.5);
  await shot(page, "swafoto-3");
  await page.keyboard.press("KeyE");
  await pass(page, 0.5);
  await page.keyboard.press("KeyP");
  await expect(page.getByTestId("minimap")).toBeVisible();
  await page.keyboard.press("KeyP");
  await page.keyboard.press("Digit3");
  await expect(page.getByTestId("photo")).toBeVisible();
  await expect(page.getByTestId("pause")).toContainText("1 dari 2");
  await shot(page, "album");
  await page.getByRole("button", { name: "Hapus foto ini" }).click();
  await expect(page.getByTestId("pause")).toContainText("1 dari 1");
  await page.getByRole("button", { name: "Lanjutkan" }).click();
  await page.keyboard.press("KeyP");
  await page.keyboard.press("Digit5");
  await expect(page.getByTestId("job").or(page.getByTestId("job-note"))).toBeVisible();
  await page.keyboard.press("KeyP");
  await page.keyboard.press("Digit4");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.phone.screen)).toBe("off");
  await page.keyboard.press("KeyM");
  expect(errors).toEqual([]);
});

test("mencegat angkot, menumpang, lalu turun", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await walkOut(page);
  const stop = (await spots(page, 2, 150))[0];
  await stand(page, stop.x + Math.sin(stop.yaw) * 0.6, stop.z + Math.cos(stop.yaw) * 0.6, stop.yaw);
  await expect(prompts(page)).toContainText(/Tunggu angkot|Cegat angkot/, { timeout: 15_000 });
  await pass(page, 1);
  await shot(page, "halte");
  await page.keyboard.press("KeyF");
  await expect(prompts(page)).toContainText("Naik angkot", { timeout: 60_000 });
  await pass(page, 1);
  await shot(page, "angkot-menepi");
  await page.keyboard.press("KeyF");
  await expect(prompts(page)).toContainText("Kiri! Turun", { timeout: 20_000 });
  const from = await page.evaluate(() => ({ ...window.__surabaya.session.viewer }));
  await expect.poll(() => page.evaluate((f) => Math.hypot(window.__surabaya.session.viewer.x - f.x, window.__surabaya.session.viewer.z - f.z), from), { timeout: 45_000 }).toBeGreaterThan(25);
  await shot(page, "angkot-jalan");
  await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 40_000 }).toBe("foot");
  await shot(page, "angkot-turun");
  expect(errors).toEqual([]);
});

test("mencegat becak, menumpang, lalu turun", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await walkOut(page);
  // Trotoar kiri Jalan Tunjungan, menghadap jalan.
  const at = await page.evaluate(() => {
    const { graph, viewer } = window.__surabaya.session;
    const { x, z, dx, dz } = graph.poseOnRoad(viewer.x, viewer.z)!;
    const out = graph.nearest(x, z, 30)!.edge.width / 2 + 1.2;
    return { x: x + dz * out, z: z - dx * out, yaw: Math.atan2(-dz, dx) };
  });
  await stand(page, at.x, at.z, at.yaw);
  const empty = Array.from({ length: 200 }, (_, i) => i / 200).find((seed) => !FLEET.becak.guests.some((_, i) => hasGuest(seed, i)))!;
  // Becak berjalan pelan dari jauh, jadi waktunya dipercepat dengan langkah tetap yang sama.
  const waitFor = (text: string) => page.evaluate(async ([text, x, z, seed]) => {
    const { session } = window.__surabaya;
    const inner = session as unknown as { step(): void };
    const label = () => document.querySelector('[data-testid="prompts"]')?.textContent ?? "";
    const limit = performance.now() + 60_000;
    for (let n = 0; !label().includes(text as string) && performance.now() < limit; n++) {
      if (text === "Cegat becak") {
        const { traffic } = session;
        const near = traffic!.movers.some((m) => m.kind === "becak" && Math.hypot(m.current.x - (x as number), m.current.z - (z as number)) < 140);
        if (n % 60 === 0 && !near) traffic!.bring("becak", x as number, z as number);
        for (const m of traffic!.movers) if (m.kind === "becak") m.seed = seed as number;
      }
      for (let i = 0; i < 5; i++) inner.step();
      await new Promise((r) => requestAnimationFrame(r));
    }
    return label();
  }, [text, at.x, at.z, empty] as const);
  expect(await waitFor("Cegat becak")).toContain("Cegat becak");
  await shot(page, "becak-datang");
  await page.keyboard.press("KeyF");
  expect(await waitFor("Naik becak")).toContain("Naik becak");
  await shot(page, "becak-menepi");
  await page.keyboard.press("KeyF");
  await expect(prompts(page)).toContainText("Kiri! Turun", { timeout: 20_000 });
  const from = await page.evaluate(() => ({ ...window.__surabaya.session.viewer }));
  await pass(page, 4);
  await shot(page, "becak-jalan");
  await expect.poll(() => page.evaluate((f) => Math.hypot(window.__surabaya.session.viewer.x - f.x, window.__surabaya.session.viewer.z - f.z), from), { timeout: 45_000 }).toBeGreaterThan(12);
  await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 40_000 }).toBe("foot");
  await shot(page, "becak-turun");
  expect(errors).toEqual([]);
});

test("bermain basket di lapangan dari peta", async ({ page }) => {
  const errors = watchErrors(page);
  await walkOut(page);
  const at = await courtside(page);
  await stand(page, at.x, at.z, at.yaw);
  await expect(prompts(page)).toContainText("Ambil bola");
  await shot(page, "basket-lapangan");
  await page.keyboard.press("KeyE");
  await pass(page, 0.9);
  await shot(page, "basket-giring");
  for (let i = 0; i < 4 && !(await page.evaluate(() => window.__surabaya.session.acts.court!.made)); i++) {
    await page.keyboard.down("Space");
    await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.court!.charge ?? 9), { intervals: [30] }).toBeGreaterThan(0.45);
    if (i === 0) await shot(page, "basket-bidik");
    await page.keyboard.up("Space");
    await pass(page, 2.3);
    await page.evaluate(() => window.__surabaya.session.acts.court!.grab());
  }
  expect(await page.evaluate(() => window.__surabaya.session.acts.court!.made)).toBeGreaterThan(0);
  await shot(page, "basket-masuk");
  expect(errors).toEqual([]);
});

test("semua kegiatan bisa dipakai dengan layar sentuh", async ({ browser }) => {
  const context = await browser.newContext(TOUCH);
  const page = await context.newPage();
  const errors = watchErrors(page);
  await walkOut(page, true);
  await page.getByTestId("touch-crouch").tap();
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.walker.crouched)).toBe(true);
  await page.getByTestId("touch-crouch").tap();
  const bench = await freeBench(page);
  await stand(page, bench.x + Math.sin(bench.yaw) * 1.2, bench.z + Math.cos(bench.yaw) * 1.2, bench.yaw + 2.4);
  await page.getByRole("button", { name: "Duduk" }).tap();
  await expect(page.getByRole("button", { name: "Berdiri" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Buka atau tutup ponsel" }).tap();
  await pass(page, 0.7);
  await shot(page, "sentuh-ponsel");
  const box = (await page.getByRole("button", { name: "Swafoto" }).boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(36);
  await page.getByRole("button", { name: "Swafoto" }).tap();
  await pass(page, 0.9);
  await shot(page, "sentuh-swafoto");
  await page.getByRole("button", { name: "Jepret" }).tap();
  await expect(page.getByTestId("message")).toContainText("Tersimpan di album");
  await page.getByRole("button", { name: "Simpan ponsel" }).tap();
  await page.getByRole("button", { name: "Berdiri" }).tap();
  await expect.poll(() => mode(page), { timeout: 10_000 }).toBe("foot");
  await shot(page, "sentuh-jalan");
  expect(errors).toEqual([]);
  await context.close();
});

test("jajan, ketus, bersandar, dan pagar dengan layar sentuh kecil saat malam hujan", async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext(SMALL);
  const page = await context.newPage();
  const errors = watchErrors(page);
  await walkOut(page, true);
  const open = await openStall(page);
  await stand(page, open.x - Math.sin(open.yaw) * 1.1, open.z - Math.cos(open.yaw) * 1.1, open.yaw);
  await page.getByRole("button", { name: "beli jajan" }).tap();
  const offer = page.getByTestId("speech").getByRole("button").first();
  await expect(offer).toContainText("Rp");
  await shot(page, "sentuh-jajan");
  await offer.tap();
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.snack?.snack.name ?? null)).not.toBeNull();
  await pass(page, 1);
  await shot(page, "sentuh-makan");
  await finished(page);
  await expect(page.getByTestId("speech")).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Ketus" }).tap({ timeout: 15_000 });
  await expect(page.getByTestId("speech").getByRole("button")).toHaveCount(2);
  await shot(page, "sentuh-ketus");

  await page.evaluate(() => window.__surabaya.useSettings.getState().set({ time: "night", weather: "rain" }));
  const wall = await findWall(page);
  await stand(page, wall.x + Math.sin(wall.yaw) * 0.7, wall.z + Math.cos(wall.yaw) * 0.7, wall.yaw + 3);
  await page.getByRole("button", { name: "Bersandar" }).tap();
  await expect(page.getByRole("button", { name: "Berdiri" })).toBeVisible({ timeout: 15_000 });
  await pass(page, 0.7);
  await shot(page, "sentuh-bersandar");
  await page.getByRole("button", { name: "Berdiri" }).tap();
  await expect.poll(() => mode(page), { timeout: 10_000 }).toBe("foot");

  const fence = await findFence(page);
  await stand(page, fence.x, fence.z, fence.yaw);
  const { send, middle } = await fingers(page);
  const [stick, jump] = [await middle("touch-stick"), await middle("touch-jump")];
  const ahead = { x: stick.x, y: stick.y - 45, id: 1 };
  await send("touchStart", [{ ...stick, id: 1 }]);
  await send("touchMove", [ahead]);
  await send("touchStart", [ahead, { ...jump, id: 2 }]);
  await shotOver(page, "sentuh-pagar");
  await send("touchEnd", []);
  await expect.poll(() => vaulting(page)).toBe(0);
  expect(errors).toEqual([]);
  await context.close();
});

test("angkot dan basket dengan layar sentuh kecil saat malam hujan", async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext(SMALL);
  const page = await context.newPage();
  const errors = watchErrors(page);
  await walkOut(page, true);
  await page.evaluate(() => window.__surabaya.useSettings.getState().set({ time: "night", weather: "rain" }));
  const stop = (await spots(page, 2, 150))[0];
  await stand(page, stop.x + Math.sin(stop.yaw) * 0.6, stop.z + Math.cos(stop.yaw) * 0.6, stop.yaw);
  await page.getByRole("button", { name: /Tunggu angkot|Cegat angkot/ }).tap({ timeout: 15_000 });
  await page.getByRole("button", { name: "Naik angkot" }).tap({ timeout: 60_000 });
  const off = page.getByRole("button", { name: "Kiri! Turun" });
  await expect(off).toBeVisible({ timeout: 20_000 });
  await pass(page, 3);
  await shot(page, "sentuh-angkot");
  await off.tap();
  await expect.poll(() => mode(page), { timeout: 40_000 }).toBe("foot");

  const at = await courtside(page);
  await stand(page, at.x, at.z, at.yaw);
  await page.getByRole("button", { name: "Ambil bola" }).tap();
  await pass(page, 0.9);
  const { send, middle } = await fingers(page);
  const shoot = await middle("touch-jump");
  await send("touchStart", [{ ...shoot, id: 1 }]);
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.court!.charge ?? 0), { intervals: [30] }).toBeGreaterThan(0.3);
  await shot(page, "sentuh-basket");
  await send("touchEnd", []);
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.acts.court!.holding)).toBe(false);
  expect(errors).toEqual([]);
  await context.close();
});
