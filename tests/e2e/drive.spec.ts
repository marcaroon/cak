import { expect, test } from "@playwright/test";
import { openPlay, phase, speed, steady, watchErrors } from "./helpers";

test("halaman awal ke mobil berjalan tanpa error", async ({ page }) => {
  const errors = watchErrors(page);
  await steady(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Surabaya Drive" })).toBeVisible();
  await expect(page.getByRole("link", { name: "© OpenStreetMap contributors" })).toHaveAttribute("href", /openstreetmap\.org\/copyright/);
  await page.getByText("Mulai Berkendara").click();
  await phase(page, "driving");
  await expect(page.getByTestId("street")).toHaveText("Jalan Tunjungan");
  await expect(page.getByTestId("timer")).toHaveCount(0);
  await page.keyboard.down("KeyW");
  await expect.poll(async () => Number(await page.getByTestId("kmh").innerText()), { timeout: 15_000 }).toBeGreaterThan(30);
  await page.keyboard.up("KeyW");
  await page.keyboard.down("KeyS");
  await expect(page.getByTestId("gear")).toHaveText("R", { timeout: 15_000 });
  await page.keyboard.up("KeyS");
  expect(errors).toEqual([]);
});

test("muat ulang langsung di /play tetap bisa dimainkan", async ({ page }) => {
  await openPlay(page, "");
  await page.reload();
  await phase(page, "driving");
  await expect(page.getByTestId("hud")).toBeVisible();
});

test("jeda, peta, kamera, dan lepas fokus", async ({ page }) => {
  await openPlay(page);
  await page.keyboard.down("KeyW");
  await expect.poll(() => speed(page)).toBeGreaterThan(6);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause")).toBeVisible();
  const where = () => page.evaluate(() => ({ ...window.__surabaya.session.car.current }));
  const before = await where();
  await page.waitForTimeout(700);
  expect(await where()).toEqual(before);
  // Waktu jeda tidak boleh ikut disimulasikan. Yang dihitung adalah langkah fisika
  // terhadap waktu nyata, sehingga hasilnya tidak bergantung pada beban komputer.
  const resumed = await page.evaluate(async () => {
    const { session } = window.__surabaya;
    const inner = session as unknown as { step(): void };
    const original = inner.step.bind(session);
    let steps = 0;
    let jump = 0;
    inner.step = () => {
      const { x, z } = session.car.current;
      original();
      steps++;
      jump = Math.max(jump, Math.hypot(session.car.current.x - x, session.car.current.z - z));
    };
    const start = performance.now();
    [...document.querySelectorAll("button")].find((b) => b.textContent === "Lanjutkan")!.click();
    await new Promise((r) => setTimeout(r, 500));
    const elapsed = (performance.now() - start) / 1000;
    inner.step = original;
    return { steps, jump, elapsed };
  });
  await phase(page, "driving");
  expect(resumed.steps).toBeGreaterThan(0);
  expect(resumed.steps).toBeLessThanOrEqual(Math.ceil(resumed.elapsed * 60) + 2);
  expect(resumed.jump).toBeLessThan(0.6);
  await page.keyboard.up("KeyW");

  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("city-map")).toBeVisible();
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("city-map")).toHaveCount(0);

  const preset = () => page.evaluate(() => window.__surabaya.session.camera.preset);
  const first = await preset();
  await page.keyboard.press("KeyC");
  expect(await preset()).not.toBe(first);

  await page.keyboard.down("KeyW");
  await page.waitForTimeout(150);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  const held = await page.evaluate(() => window.__surabaya.session.input.read({ forward: 9, backward: 9, steer: 9, handbrake: true }));
  expect(held).toEqual({ forward: 0, backward: 0, steer: 0, handbrake: false });
});

test("mobil terbalik kembali ke jalan dan batas peta menahan mobil", async ({ page }) => {
  await openPlay(page);
  await page.evaluate(() => {
    const { car } = window.__surabaya.session;
    const p = car.body.translation();
    car.body.setTranslation({ x: p.x, y: 1.6, z: p.z }, true);
    car.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
  });
  await expect(page.getByText(/terbalik/i)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.car.upright)).toBeGreaterThan(0.98);

  // Tabrak pagar di ujung jalan yang terpotong batas wilayah.
  const start = await page.evaluate(async () => {
    const { session } = window.__surabaya;
    const map = (session as unknown as { options: { map: { manifest: { barriers: number[][]; boundary: number[][] } } } }).options.map;
    const [x0, z0, x1, z1] = map.manifest.barriers[0];
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const hit = session.graph.nearest(mx, mz, 40)!;
    const length = Math.hypot(x1 - x0, z1 - z0);
    let [nx, nz] = [(z1 - z0) / length, -(x1 - x0) / length];
    const centre = map.manifest.boundary.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]).map((v) => v / map.manifest.boundary.length);
    if ((centre[0] - mx) * nx + (centre[1] - mz) * nz > 0) [nx, nz] = [-nx, -nz];
    session.car.place(hit.x - nx * 16, hit.z - nz * 16, nx, nz);
    session.car.body.setLinvel({ x: nx * 22, y: 0, z: nz * 22 }, true);
    return { mx, mz, nx, nz };
  });
  await page.keyboard.down("KeyW");
  await expect(page.getByText(/Batas peta/)).toBeVisible();
  await page.waitForTimeout(2500);
  const beyond = await page.evaluate((s) => {
    const { x, z } = window.__surabaya.session.car.current;
    return (x - s.mx) * s.nx + (z - s.mz) * s.nz;
  }, start);
  expect(beyond).toBeLessThan(0.5);
});

test("setir sentuh menerima beberapa jari", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await openPlay(page);
  const centre = async (id: string) => {
    const b = (await page.getByTestId(`touch-${id}`).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const [gas, left] = [{ ...(await centre("gas")), id: 1 }, { ...(await centre("left")), id: 2 }];
  const cdp = await context.newCDPSession(page);
  const read = () => page.evaluate(() => window.__surabaya.session.input.read({ forward: 0, backward: 0, steer: 0, handbrake: false }));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [gas] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [gas, left] });
  expect(await read()).toMatchObject({ forward: 1, steer: 1 });
  await expect.poll(() => speed(page)).toBeGreaterThan(3);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  expect(await read()).toMatchObject({ forward: 0, steer: 0 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("rotate")).toBeVisible();
  await phase(page, "paused");
  await context.close();
});
