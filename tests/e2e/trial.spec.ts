import { expect, test } from "@playwright/test";
import { finishTrial, openPlay, phase, watchErrors } from "./helpers";

test("Kejar Waktu: hitung mundur, finis, rekor tersimpan, ghost, dan selisih waktu", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page, "?mode=waktu&uji");
  await expect(page.getByTestId("countdown")).toBeVisible();
  await phase(page, "driving");
  await expect(page.getByTestId("timer")).toBeVisible();
  await finishTrial(page, 15);
  await expect(page.getByTestId("finish-time")).toHaveText(/^\d:\d\d,\d\d$/);
  await expect(page.getByText("Waktu pertamamu tersimpan.")).toBeVisible();
  const saved = await page.evaluate(() => window.__surabaya.session.best!.time);
  expect(saved).toBeGreaterThan(200);

  // Rekor dan ghost harus bertahan setelah halaman dimuat ulang.
  await openPlay(page, "?mode=waktu&uji");
  expect(await page.evaluate(() => window.__surabaya.session.best!.time)).toBe(saved);
  await phase(page, "driving");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.ghostVisible)).toBe(true);
  await finishTrial(page, 20);
  await expect(page.getByTestId("finish-delta")).toHaveText(/^−.*Rekor baru!$/);

  // Ulangi langsung dari layar hasil.
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await phase(page, "countdown");
  await expect(page.getByTestId("finish")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("R mengulang percobaan, bukan menyelamatkan posisi", async ({ page }) => {
  await openPlay(page, "?mode=waktu&uji");
  await phase(page, "driving");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1500);
  await page.keyboard.up("KeyW");
  await page.keyboard.press("KeyR");
  await phase(page, "countdown");
  expect(await page.evaluate(() => window.__surabaya.session.trial!.time)).toBe(0);
});
