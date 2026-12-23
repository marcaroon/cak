import { expect, test, type Page } from "@playwright/test";
import { light, openPlay, phase, steady, watchErrors } from "./helpers";

const cleanSwitch = (page: Page) => page.getByRole("switch", { name: /^Layar bersih/ });

async function expectClean(page: Page) {
  for (const id of ["minimap", "clock", "speed", "street", "hint", "fps"]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
}

test("layar bersih tersimpan, peta besar dan pesanan tetap bisa dipakai", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  const pause = () => page.keyboard.press("Escape");
  const settings = () => page.getByRole("button", { name: "Pengaturan" }).click();
  await expect(page.getByTestId("minimap")).toBeVisible();
  await pause();
  await settings();
  await expect(cleanSwitch(page)).not.toBeChecked();
  await page.getByRole("switch", { name: "Tampilkan FPS" }).check();
  await cleanSwitch(page).press("Space");
  await pause();
  await phase(page, "driving");
  await expectClean(page);
  await page.reload();
  await phase(page, "driving");
  await expectClean(page);
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("city-map")).toBeVisible();
  await page.keyboard.press("KeyM");
  await page.keyboard.press("KeyJ");
  await expect(page.getByTestId("job")).toContainText("Ambil");
  await expectClean(page);
  await pause();
  await settings();
  await expect(cleanSwitch(page)).toBeChecked();
  await cleanSwitch(page).uncheck();
  await pause();
  await phase(page, "driving");
  for (const id of ["minimap", "clock", "speed", "fps"]) await expect(page.getByTestId(id)).toBeVisible();
  expect(errors).toEqual([]);
});

test("pengaturan awal berlaku di Kejar Waktu tanpa menyembunyikan hitung mundur dan waktu", async ({ page }) => {
  await light(page);
  await steady(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Pengaturan" }).click();
  await cleanSwitch(page).check();
  await page.getByRole("button", { name: "Selesai" }).click();
  await page.getByText("Kejar Waktu", { exact: true }).click();
  await page.getByTestId("start").click();
  await phase(page, "countdown");
  await expect(page.getByTestId("countdown")).toBeVisible();
  await phase(page, "driving");
  await expectClean(page);
  await expect(page.getByTestId("trial-hud")).toContainText("Checkpoint");
  await expect(page.getByTestId("timer")).not.toHaveText("0:00,00");
});
