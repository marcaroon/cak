import { expect, test } from "@playwright/test";
import { phase } from "./helpers";

test("gagal mengambil peta menampilkan pesan dan bisa dicoba lagi", async ({ page }) => {
  await page.route("**/maps/**", (r) => r.abort());
  await page.goto("/play");
  await expect(page.getByTestId("error")).toBeVisible({ timeout: 30_000 });
  await page.unroute("**/maps/**");
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await phase(page, "driving");
});

test("tanpa WebGL 2 ada penjelasan yang bisa ditindaklanjuti", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : original.call(this, type, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto("/play");
  await expect(page.getByTestId("error")).toContainText("WebGL 2");
});

test("pengaturan kualitas dan suara bertahan setelah muat ulang", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Pengaturan" }).click();
  await page.getByText("Rendah", { exact: true }).click();
  await page.getByText("Bisukan suara").click();
  await page.reload();
  await page.getByRole("button", { name: "Pengaturan" }).click();
  await expect(page.getByRole("radio", { name: "Rendah" })).toBeChecked();
  await expect(page.getByRole("switch", { name: "Bisukan suara" })).toBeChecked();
});
