import { expect, test, type Page } from "@playwright/test";
import type { MeshStandardMaterial, Scene } from "three";
import { openPlay, phase, speed, watchErrors } from "./helpers";

async function earnings(page: Page, earned: number) {
  await page.addInitScript((earned) => {
    const key = "surabaya-drive:narik";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ trips: 6, earned, stars: 30 }));
  }, earned);
}

/** Periksa material yang benar-benar dipasang, termasuk pintu model lama. */
async function colors(page: Page) {
  return page.evaluate(() => {
    const { scene } = window.__surabaya as typeof window.__surabaya & { scene: Scene };
    const colors = new Set<string>();
    scene.traverse((object) => {
      const material = (object as { material?: MeshStandardMaterial }).material;
      if (material?.name === "paint") colors.add(material.color.getHexString());
    });
    return [...colors];
  });
}

const hasMotor = (page: Page) => page.evaluate(() =>
  window.__surabaya.session.garage.rides.filter((r) => r.seed === null && r.sim.spec.kind === "motor").length);

test("Garasi: pasang cat, datangkan dan kendarai motor, lalu muat ulang", async ({ page }) => {
  const errors = watchErrors(page);
  await earnings(page, 200_000);
  await openPlay(page);
  await page.keyboard.press("Escape");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const funds = page.getByRole("dialog", { name: "Garasi" }).getByRole("status");
  await button("Garasi").press("Enter");
  await expect(funds).toContainText("Rp200.000");
  await expect.poll(() => colors(page)).toEqual(["0f6b43"]);
  const red = page.getByRole("button", { name: /Merah/ });
  await red.press("Enter");
  await expect.poll(() => colors(page)).toEqual(["ce342c"]);
  await page.getByRole("button", { name: /Hijau/ }).press("Space");
  await expect.poll(() => colors(page)).toEqual(["0f6b43"]);
  await red.press("Enter");
  await expect(funds).toContainText("Rp150.000");
  await button("Beli Motor").press("Enter", { timeout: 40_000 });
  await expect(funds).toContainText("Rp0");
  await expect(page.getByRole("button", { name: /Biru/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Biru/ })).toContainText("Kurang Rp50.000");
  await button("Datangkan Motor").press("Enter");
  await expect(page.getByText(/sudah di tepi jalan/)).toBeVisible();
  await button("Datangkan Motor").press("Enter");
  expect(await hasMotor(page)).toBe(1);
  await page.keyboard.press("Escape");
  await phase(page, "driving");
  await page.keyboard.press("KeyF");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.mode), { timeout: 15_000 }).toBe("foot");
  // Tempatkan pemain di sisi naik. Motor tetap di tempat yang dipilih Garasi.
  const clearance = await page.evaluate(() => {
    const { garage, graph, player } = window.__surabaya.session;
    const bike = garage.rides.find((ride) => ride.sim.spec.bike)!.sim;
    const { x, z, qy, qw } = bike.current;
    const yaw = 2 * Math.atan2(qy, qw);
    const sx = x + Math.cos(yaw) * 0.95;
    const sz = z - Math.sin(yaw) * 0.95;
    player.walker.place(sx, player.ground(sx, sz, 2) + 0.05, sz, yaw);
    const hit = graph.nearest(x, z)!;
    return hit.distance - hit.edge.width / 2 - bike.spec.size.w / 2;
  });
  expect(clearance).toBeGreaterThan(0);
  await expect(page.getByTestId("prompts")).toContainText("Naik motor");
  await page.keyboard.press("KeyF");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.mode), { timeout: 15_000 }).toBe("car");
  expect(await page.evaluate(() => window.__surabaya.session.car.spec.kind)).toBe("motor");
  await page.keyboard.down("KeyW");
  await expect.poll(() => speed(page)).toBeGreaterThan(3);
  await page.keyboard.up("KeyW");
  await page.reload();
  await phase(page, "driving");
  await expect.poll(() => hasMotor(page), { timeout: 40_000 }).toBe(1);
  await expect.poll(() => colors(page)).toEqual(["ce342c"]);
  await page.keyboard.press("Escape");
  await button("Garasi").click();
  await expect(red).toHaveAttribute("aria-pressed", "true");
  await expect(button("Datangkan Motor")).toBeEnabled();
  await expect(funds).toContainText("Rp0");
  expect(errors).toEqual([]);
});

test("model motor gagal dimuat, saldo aman dan MPV tetap tersedia", async ({ page }) => {
  await earnings(page, 400_000);
  await page.route("**/vehicles/motor.glb", (route) => route.abort());
  await openPlay(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Garasi" }).click();
  await expect(page.getByRole("button", { name: "Gagal dimuat Motor" })).toBeDisabled({ timeout: 40_000 });
  await expect(page.getByRole("button", { name: "Beli MPV" })).toBeEnabled({ timeout: 40_000 });
  expect(await page.evaluate(() => window.__surabaya.session.buy("motor"))).toBeNull();
  expect(await hasMotor(page)).toBe(0);
  await expect(page.getByText("Saldo Rp400.000")).toBeVisible();
});

test("Kejar Waktu hanya memakai hatchback meski punya motor", async ({ page }) => {
  await earnings(page, 200_000);
  await page.addInitScript(() => localStorage.setItem("surabaya-drive:garasi", JSON.stringify({
    paid: { motor: 150_000, blue: 50_000 }, paint: "blue", delivered: "motor",
  })));
  await openPlay(page, "?mode=waktu&uji");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause")).toBeVisible();
  await expect(page.getByRole("button", { name: "Garasi" })).toHaveCount(0);
  await expect.poll(() => colors(page)).toEqual(["2470d1"]);
  expect(await page.evaluate(() => {
    const { session } = window.__surabaya;
    session.deliver("motor");
    session.restart();
    return [session.car.spec.kind, session.garage.rides.length, session.car === session.garage.own.sim];
  })).toEqual(["hatchback", 1, true]);
});

test("Garasi sentuh mendatar: saldo kurang dan pembelian pikap serta MPV", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await earnings(page, 700_000);
  await openPlay(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Jeda").tap();
  await button("Garasi").tap();
  for (const name of ["Pikap", "MPV"]) {
    await button(`Beli ${name}`).tap({ timeout: 40_000 });
    await button(`Datangkan ${name}`).tap();
    await expect(page.getByText(/sudah di tepi jalan/)).toBeVisible();
  }
  await expect(button("Beli Motor")).toBeDisabled();
  await expect(button("Beli Motor")).toContainText("Kurang Rp150.000");
  const panel = page.getByRole("dialog", { name: "Garasi" });
  expect(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight)).toBe(true);
  await button("Kembali").tap();
  await button("Lanjutkan").tap();
  await phase(page, "driving");
  await context.close();
});

test("lima kendaraan baru bisa dibeli, dinaiki, dan dijalankan", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await earnings(page, 3_000_000);
  await openPlay(page);
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.available.size), { timeout: 60_000 }).toBeGreaterThanOrEqual(10);
  for (const kind of ["bebek", "citycar", "sedan", "suv", "boxtruck"] as const) {
    await page.evaluate((kind) => {
      const { session } = window.__surabaya;
      session.buy(kind);
      const p = session.startPose;
      session.car.place(p.x, p.z, p.dx, p.dz);
    }, kind);
    await page.keyboard.press("KeyF");
    await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.mode), { timeout: 15_000 }).toBe("foot");
    expect(await page.evaluate((kind) => {
      const { session } = window.__surabaya;
      const { garage, player } = session;
      const said = session.deliver(kind);
      const sim = garage.rides.find((r) => r.seed === null && r.sim.spec.kind === kind)!.sim;
      const { x, z, qy, qw } = sim.current;
      const yaw = 2 * Math.atan2(qy, qw);
      // Sisi kanan, tempat setirnya.
      const out = sim.spec.size.w / 2 + 0.5;
      const [sx, sz] = [x - Math.cos(yaw) * out, z + Math.sin(yaw) * out];
      player.walker.place(sx, player.ground(sx, sz, 2) + 0.05, sz, yaw);
      return said;
    }, kind)).toContain("tepi jalan");
    await expect(page.getByTestId("prompts")).toContainText("Naik", { timeout: 10_000 });
    await page.keyboard.press("KeyF");
    await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.mode), { timeout: 15_000 }).toBe("car");
    expect(await page.evaluate(() => window.__surabaya.session.car.spec.kind)).toBe(kind);
    await page.keyboard.down("KeyW");
    await expect.poll(() => speed(page), { timeout: 15_000 }).toBeGreaterThan(3);
    await page.keyboard.up("KeyW");
    await page.keyboard.down("KeyS");
    await expect.poll(() => speed(page), { timeout: 15_000 }).toBeLessThan(1);
    await page.keyboard.up("KeyS");
  }
  expect(errors).toEqual([]);
});
