import { expect, test, type Page } from "@playwright/test";
import { openPlay, phase, watchErrors } from "./helpers";

async function approach(page: Page) {
  await page.waitForFunction(() => {
    const { player, people } = window.__surabaya.session;
    if (player.mode !== "foot") return false;
    const c = people.list.find((c) => c.y > 0.08 && (c.state === "walk" || c.state === "stand"));
    if (!c) return false;
    player.walker.place(c.x + Math.sin(c.yaw) * 1.5, c.y, c.z + Math.cos(c.yaw) * 1.5, c.yaw + Math.PI);
    return true;
  }, undefined, { timeout: 30_000 });
  await expect(page.getByTestId("prompts")).toContainText("Sapa");
}

test("jawaban keyboard hanya berlaku sekali saat bermain, tidak saat jeda atau membuka peta", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  await page.keyboard.press("KeyF");
  await approach(page);
  await page.keyboard.press("KeyE");
  const speech = page.getByTestId("speech");
  await expect(speech.getByRole("button")).toHaveCount(2);
  await page.keyboard.press("KeyE");
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("city-map")).toBeVisible();
  await page.keyboard.press("Digit2");
  await page.keyboard.press("KeyM");
  await page.keyboard.press("Escape");
  await phase(page, "paused");
  await page.keyboard.press("Digit2");
  await page.getByRole("button", { name: "Lanjutkan" }).click();
  await expect(speech).toContainText("Apa kabar");
  await page.keyboard.press("Digit1");
  await page.keyboard.press("Digit2");
  await expect(speech.getByRole("button")).toHaveCount(0);
  await expect(speech).toContainText("Apik, Cak");
  await expect(speech).toContainText("Baik, Mas");
  await expect(speech).toHaveCount(0, { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test("menjauh membatalkan pilihan dan jawaban lama diabaikan", async ({ page }) => {
  await openPlay(page);
  await page.keyboard.press("KeyF");
  await approach(page);
  await page.keyboard.press("KeyE");
  const speech = page.getByTestId("speech");
  await expect(speech.getByRole("button")).toHaveCount(2);
  await page.evaluate(() => {
    const { player, car } = window.__surabaya.session;
    player.walker.place(car.current.x + 2, 0.05, car.current.z, 0);
  });
  await expect(speech).toHaveCount(0, { timeout: 3000 });
  await page.keyboard.press("Digit2");
  await expect(speech).toHaveCount(0);
});

test.describe("ponsel mendatar", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 640, height: 360 } });

  test("layar bersih di ponsel: peta, tongkat dan pilihan jawaban sentuh tetap aktif", async ({ page }) => {
    const errors = watchErrors(page);
    await openPlay(page);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Jeda").tap();
    await button("Pengaturan").tap();
    await page.getByRole("switch", { name: /^Layar bersih/ }).tap();
    await button("Selesai").tap();
    await button("Lanjutkan").tap();
    await expect(page.getByTestId("minimap")).toHaveCount(0);
    await button("Buka peta").tap();
    await button("Tutup peta").tap();
    await page.getByTestId("touch-leave").tap();
    await approach(page);
    await button("Sapa").tap();
    const speech = page.getByTestId("speech");
    await expect(speech.getByRole("button")).toHaveCount(2);
    await expect(button("Agak capek")).toBeInViewport({ ratio: 1 });
    const stick = (await page.getByTestId("touch-stick").boundingBox())!;
    const reply = (await button("Agak capek").boundingBox())!;
    expect(reply.height).toBeGreaterThanOrEqual(44);
    const finger = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2, id: 1 };
    const tap = { x: reply.x + reply.width / 2, y: reply.y + reply.height / 2, id: 2 };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger, tap] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [tap] });
    await expect(speech).toContainText("Lungguh dhisik");
    await expect(speech).toContainText("Duduk dulu");
    await expect(speech.getByRole("button")).toHaveCount(0);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await button("Jeda").tap();
    await button("Ulang dari Tunjungan").tap();
    await phase(page, "driving");
    await expect(speech).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
