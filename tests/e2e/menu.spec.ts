import { expect, test, type Page } from "@playwright/test";
import { openPlay, phase, watchErrors } from "./helpers";

/*
 * Menjaga docs/PANDUAN-TAMPILAN.md: menu tanpa kotak, tulisan kecil, dan
 * karakter serta mobil diperlihatkan langsung di kota.
 */
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Ukuran huruf terbesar yang sedang terlihat di dalam sebuah elemen, dalam piksel. */
const largestText = (page: Page, selector: string) =>
  page.locator(selector).evaluate((root) => {
    let most = 0;
    for (const e of root.querySelectorAll<HTMLElement>("*")) {
      const own = [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if (own && e.checkVisibility()) most = Math.max(most, parseFloat(getComputedStyle(e).fontSize));
    }
    return most;
  });

/** Elemen di menu yang tampak seperti kotak: berlatar warna, bersudut tumpul, dan besar. */
const boxes = (page: Page) =>
  page.locator("dialog").evaluate((dialog) =>
    [dialog, ...dialog.querySelectorAll<HTMLElement>("*")]
      .filter((e) => {
        const s = getComputedStyle(e);
        const { width, height } = e.getBoundingClientRect();
        return width > 60 && height > 24 && (s.boxShadow !== "none" || parseFloat(s.borderTopLeftRadius) > 0) && s.backgroundColor !== "rgba(0, 0, 0, 0)";
      })
      .map((e) => `${e.tagName} ${e.className}`));

const stage = (page: Page) =>
  page.evaluate(() => ({ dressing: window.__surabaya.session.showroom!.dressing, canvases: document.querySelectorAll("canvas:not([data-testid])").length }));

test("menu jeda tanpa kotak, HUD tersembunyi, dan bisa dijelajahi dengan panah", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  expect(await largestText(page, '[data-testid="hud"]')).toBeLessThanOrEqual(24);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause")).toBeVisible();
  await expect(page.getByTestId("hud")).toBeHidden();
  await expect(button(page, "Lanjutkan")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(button(page, "Karakter")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("link", { name: "Halaman awal" })).toBeFocused();
  for (const view of ["Karakter", "Garasi", "Pengaturan"]) {
    await button(page, view).click();
    expect(await boxes(page), view).toEqual([]);
    expect(await largestText(page, "dialog"), view).toBeLessThanOrEqual(28);
    await button(page, view === "Pengaturan" ? "Selesai" : "Kembali").click();
  }
  await button(page, "Lanjutkan").click();
  await phase(page, "driving");
  await expect(page.getByTestId("hud")).toBeVisible();
  expect(errors).toEqual([]);
});

test("karakter dicoba di kota tanpa kanvas kedua, dan mundur tidak mengubah apa pun", async ({ page }) => {
  await openPlay(page);
  await page.keyboard.press("Escape");
  await button(page, "Karakter").click();
  await button(page, "Karakter berikutnya").click();
  await expect(button(page, "Pakai")).toBeEnabled();
  expect(await stage(page)).toEqual({ dressing: true, canvases: 1 });
  await button(page, "Putar").click();
  await expect(page.getByRole("img", { name: "Rani dari belakang" })).toBeVisible();
  // Menutup langsung dari menu ini juga harus mengembalikan kameranya.
  await page.keyboard.press("Escape");
  await phase(page, "driving");
  expect((await stage(page)).dressing).toBe(false);
  await page.keyboard.press("Escape");
  await button(page, "Karakter").click();
  await expect(page.getByText("Bayu", { exact: true })).toBeVisible();
});

test("kursor lepas saat jeda, walau penguncinya baru dijawab browser sesudah menu terbuka", async ({ page }) => {
  await openPlay(page);
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => window.__surabaya.session.player.mode === "foot" && document.pointerLockElement);
  await page.keyboard.press("KeyM");
  await page.waitForFunction(() => !document.pointerLockElement);
  // Menutup peta meminta kursor dikunci lagi; jeda datang sebelum permintaannya dijawab.
  await page.evaluate(() => {
    const { session } = window.__surabaya;
    session.toggleMap(false);
    session.pause();
  });
  await phase(page, "paused");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  await button(page, "Lanjutkan").click({ timeout: 5000 });
  await phase(page, "driving");
});

test("Layar bersih tetap memberi tahu alasan penolakan dan waktu lomba tetap kecil", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("surabaya-drive:settings", JSON.stringify({ state: { quality: "low", cleanScreen: true }, version: 1 })));
  await openPlay(page, "?uji&mode=waktu");
  await phase(page, "driving");
  await page.keyboard.press("KeyC");
  await expect(page.getByTestId("message")).toHaveCount(0);
  await page.keyboard.press("KeyF");
  await expect(page.getByTestId("message")).toContainText("tetap di mobil");
  const timer = (await page.getByTestId("trial-hud").boundingBox())!;
  expect(timer.x + timer.width).toBeLessThan(1280 * 0.4);
  expect(await largestText(page, '[data-testid="trial-hud"]')).toBeLessThanOrEqual(20);
});

test.describe("ponsel terkecil", () => {
  test.use({ viewport: { width: 640, height: 360 }, hasTouch: true });

  test("kolom menu tidak menimpa mobil dan keterangan di sudut", async ({ page }) => {
    await openPlay(page);
    await page.getByRole("button", { name: "Jeda", exact: true }).tap();
    for (const view of ["Karakter", "Garasi"]) {
      await button(page, view).tap();
      const column = (await page.locator("dialog .menu-body").boundingBox())!;
      expect(column.x + column.width, view).toBeLessThanOrEqual(640 * 0.47);
      await button(page, "Kembali").tap();
    }
    await button(page, "Lanjutkan").tap();
    await page.evaluate(() => window.__surabaya.session.openAlbum());
    await expect(page.getByTestId("pause")).toContainText("Belum ada foto");
    const album = (await page.locator("dialog .menu-body").boundingBox())!;
    expect(album.x + album.width, "Album").toBeLessThanOrEqual(640 * 0.47);
    expect(await boxes(page), "Album").toEqual([]);
    expect(await largestText(page, "dialog"), "Album").toBeLessThanOrEqual(28);
    await button(page, "Lanjutkan").tap();
    await page.getByRole("button", { name: "Jeda", exact: true }).tap();
    await expect(page.locator(".credit")).toBeVisible();
    await button(page, "Pengaturan").tap();
    await expect(page.locator(".credit")).toBeHidden();
  });
});
