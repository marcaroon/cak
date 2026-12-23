import { expect, test, type Page } from "@playwright/test";
import type { MeshStandardMaterial, Scene, SkinnedMesh } from "three";
import { openPlay, phase, watchErrors } from "./helpers";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Hitung semua model yang dicelup di dunia. Warga tetap memakai gambar bawaan. */
function dressed(page: Page) {
  return page.evaluate(() => {
    const { scene } = window.__surabaya as typeof window.__surabaya & { scene: Scene };
    const result: string[] = [];
    scene.traverse((o) => {
      if (!(o as SkinnedMesh).isSkinnedMesh) return;
      const material = (o as SkinnedMesh).material as MeshStandardMaterial;
      if (material.map?.image instanceof HTMLCanvasElement) {
        result.push((material.normalMap!.image as HTMLImageElement).src.split("/").pop()!);
      }
    });
    return result;
  });
}

test("pratinjau bisa dibatalkan, pilihan berlaku saat berjalan dan setelah muat ulang", async ({ page }) => {
  const errors = watchErrors(page);
  const enter = (name: string) => button(page, name).press("Enter");
  await openPlay(page);
  await page.keyboard.press("Escape");
  await enter("Karakter");
  await enter("Karakter sebelumnya");
  await enter("Kotak");
  await expect(button(page, "Pakai")).toBeEnabled();
  await enter("Kembali");
  expect(await dressed(page)).toEqual([]);
  await enter("Karakter");
  await expect(page.getByText("Bayu", { exact: true })).toBeVisible();
  await enter("Karakter berikutnya");
  await enter("Garis");
  await expect(button(page, "Pakai")).toBeEnabled();
  await enter("Pakai");
  await enter("Lanjutkan");
  await page.keyboard.press("KeyF");
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.player.mode)).toBe("foot");
  await expect.poll(() => dressed(page)).toEqual(["f1-normal.webp"]);
  await page.reload();
  await phase(page, "driving");
  expect(await dressed(page)).toEqual(["f1-normal.webp"]);
  await page.keyboard.press("Escape");
  await enter("Karakter");
  await expect(page.getByText("Rani", { exact: true })).toBeVisible();
  await expect(button(page, "Garis")).toHaveAttribute("aria-pressed", "true");
  await enter("Asli");
  await expect(button(page, "Pakai")).toBeEnabled();
  await enter("Pakai");
  await expect.poll(() => dressed(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("model tersimpan gagal dimuat, pemain awal tersedia dan pilihan bisa dicoba lagi", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("surabaya-drive:karakter", JSON.stringify({ character: "m4", style: "check" })));
  const path = "**/people/m4.glb";
  await page.route(path, (r) => r.abort());
  await openPlay(page, "?mode=waktu&uji");
  await page.keyboard.press("Escape");
  await button(page, "Karakter").click();
  await expect(page.getByText("Bayu", { exact: true })).toBeVisible();
  await button(page, "Karakter sebelumnya").click();
  await expect(page.getByRole("dialog", { name: "Karakter" }).getByRole("alert")).toContainText("Karakter gagal dimuat");
  await expect(button(page, "Pakai")).toBeDisabled();
  await page.unroute(path);
  await button(page, "Coba lagi").click();
  await button(page, "Biru").click();
  await button(page, "Pakai").click();
  await expect.poll(() => dressed(page)).toEqual(["m4-normal.webp"]);
  expect(await page.evaluate(() => window.__surabaya.session.car.spec.kind)).toBe("hatchback");
});

test.describe("layar sentuh", () => {
  test.use({ hasTouch: true, viewport: { width: 640, height: 360 } });

  test("putar dan ganti karakter tanpa menggulir panel", async ({ page }) => {
    const errors = watchErrors(page);
    const tap = (name: string) => button(page, name).tap();
    await openPlay(page);
    await tap("Jeda");
    await tap("Karakter");
    await tap("Karakter berikutnya");
    await tap("Karakter berikutnya");
    await tap("Hijau");
    await tap("Putar");
    await expect(page.getByRole("img", { name: "Dimas dari belakang" })).toBeVisible();
    const panel = page.getByRole("dialog", { name: "Karakter" });
    expect(await panel.evaluate((d) => d.scrollHeight === d.clientHeight && d.scrollWidth === d.clientWidth)).toBe(true);
    await tap("Pakai");
    await tap("Lanjutkan");
    await phase(page, "driving");
    expect(await dressed(page)).toEqual(["m1-normal.webp"]);
    expect(errors).toEqual([]);
  });
});
