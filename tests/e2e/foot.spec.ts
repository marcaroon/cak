import { expect, test, type Page } from "@playwright/test";
import { openPlay, watchErrors } from "./helpers";

const mode = (page: Page) => page.evaluate(() => window.__surabaya.session.player.mode);
const onFoot = (page: Page) => expect.poll(() => mode(page), { timeout: 15_000 }).toBe("foot");
const spot = (page: Page) => page.evaluate(() => ({ ...window.__surabaya.session.player.walker.current }));

/** Pindahkan pemain ke depan warga terdekat yang berada di trotoar. */
async function meetSomeone(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.people.list.filter((c) => c.y > 0.08 && c.state !== "dodge").length), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.evaluate(() => {
    const { player, people } = window.__surabaya.session;
    const c = people.list.find((q) => q.y > 0.08 && q.state !== "dodge")!;
    player.walker.place(c.x + Math.sin(c.yaw) * 1.6, c.y, c.z + Math.cos(c.yaw) * 1.6, c.yaw + Math.PI);
  });
}

test("turun, berjalan, menyapa warga, lalu naik mobil lagi", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  await expect(page.getByTestId("speed")).toBeVisible();
  await page.keyboard.press("KeyF");
  await onFoot(page);
  await expect(page.getByTestId("speed")).toHaveCount(0);
  await expect(page.getByTestId("prompts")).toContainText("Naik mobil");

  const start = await spot(page);
  await page.keyboard.down("KeyW");
  await page.keyboard.down("ShiftLeft");
  await expect.poll(async () => Math.hypot((await spot(page)).x - start.x, (await spot(page)).z - start.z), { timeout: 15_000 }).toBeGreaterThan(6);
  await page.keyboard.up("ShiftLeft");
  await page.keyboard.up("KeyW");
  // Terlalu jauh dari mobil: tombol F tidak lagi ditawarkan.
  await expect(page.getByTestId("prompts")).not.toContainText("Naik mobil");

  await meetSomeone(page);
  await expect(page.getByTestId("prompts")).toContainText("Sapa");
  await page.keyboard.press("KeyE");
  await expect(page.getByTestId("speech").locator("p")).toHaveCount(2);
  await expect(page.getByTestId("speech")).toHaveCount(0, { timeout: 15_000 });

  // R mendatangkan mobil, F menaikinya.
  await page.keyboard.press("KeyR");
  await page.evaluate(() => {
    const { player, car } = window.__surabaya.session;
    player.walker.place(car.current.x + 2.4, 0.02, car.current.z + 2.4, 0);
  });
  await expect(page.getByTestId("prompts")).toContainText("Naik mobil");
  await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 20_000 }).toBe("car");
  await expect(page.getByTestId("speed")).toBeVisible();
  await page.keyboard.down("KeyW");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.car.speed), { timeout: 15_000 }).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test("layar bersih saat bermain: petunjuk hilang dan tidak ada tombol tetap", async ({ page }) => {
  await openPlay(page);
  await expect(page.getByTestId("hint")).toContainText("Setir");
  await expect(page.getByTestId("hud").getByRole("button")).toHaveCount(0);
  await page.keyboard.down("KeyW");
  await expect(page.getByTestId("hint")).toHaveCount(0);
  await page.keyboard.up("KeyW");
  await expect.poll(() => page.getByTestId("street").evaluate((e) => getComputedStyle(e).visibility), { timeout: 15_000 }).toBe("hidden");
  // Daftar lengkap selalu ada di menu jeda.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause").getByTestId("controls")).toContainText("Turun dari mobil");
});

test("Kejar Waktu tetap di mobil", async ({ page }) => {
  await openPlay(page, "?uji&mode=waktu");
  await expect(page.getByTestId("play")).toHaveAttribute("data-phase", "driving", { timeout: 15_000 });
  await page.keyboard.press("KeyF");
  await expect(page.getByTestId("message")).toContainText("tetap di mobil");
  expect(await mode(page)).toBe("car");
});

test("jalan kaki dengan layar sentuh", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await openPlay(page);
  await page.getByTestId("touch-leave").tap();
  await onFoot(page);
  const box = (await page.getByTestId("touch-stick").boundingBox())!;
  const c = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
  const look = { x: 520, y: 190, id: 2 };
  const pushed = { ...c, y: c.y - 60 };
  const cdp = await context.newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: { x: number; y: number; id: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const start = await spot(page);
  const view = () => page.evaluate(() => window.__surabaya.session.footCamera.yaw);
  await send("touchStart", [c]);
  await send("touchMove", [pushed]);
  await expect.poll(async () => Math.hypot((await spot(page)).x - start.x, (await spot(page)).z - start.z), { timeout: 15_000 }).toBeGreaterThan(1.5);
  const before = await view();
  await send("touchStart", [pushed, look]);
  await send("touchMove", [pushed, { ...look, x: look.x + 90 }]);
  await expect.poll(async () => Math.abs((await view()) - before)).toBeGreaterThan(0.2);
  // Ibu jari kiri masih menahan tongkat: tombol lain tetap harus bereaksi.
  const camera = (await page.getByRole("button", { name: "Ganti jarak kamera" }).boundingBox())!;
  // Pada touchEnd, protokol Chrome meminta titik yang diangkat, bukan yang tersisa.
  const press = { x: camera.x + camera.width / 2, y: camera.y + camera.height / 2, id: 3 };
  const zoom = () => page.evaluate(() => window.__surabaya.session.footCamera.preset);
  const near = await zoom();
  await send("touchEnd", [{ ...look, x: look.x + 90 }]);
  await send("touchStart", [pushed, press]);
  await send("touchEnd", [press]);
  await expect.poll(zoom).not.toBe(near);
  await send("touchEnd", []);
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.walker.speed)).toBe(0);
  await page.getByRole("button", { name: "Jeda" }).tap();
  await expect(page.getByTestId("pause")).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});
