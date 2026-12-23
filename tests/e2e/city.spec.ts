import { expect, test, type Page } from "@playwright/test";
import { CLEAR, light, openPlay, phase, speed, steady, watchErrors } from "./helpers";

const mode = (page: Page) => page.evaluate(() => window.__surabaya.session.player.mode);

test("kota hidup: kendaraan warga muncul dan bergerak", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  // Pukul 22.30 sampai 04.30 jalanan sengaja lengang, jadi jamnya dikunci ke siang.
  await page.evaluate(() => window.__surabaya.useSettings.getState().set({ time: "noon" }));
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.traffic!.movers.length), { timeout: 30_000 }).toBeGreaterThan(12);
  const travelled = await page.evaluate(async () => {
    const { session } = window.__surabaya;
    const before = new Map(session.traffic!.movers.map((m) => [m.id, { x: m.current.x, z: m.current.z }]));
    await new Promise((r) => setTimeout(r, 4000));
    return session.traffic!.movers.filter((m) => before.has(m.id) && Math.hypot(m.current.x - before.get(m.id)!.x, m.current.z - before.get(m.id)!.z) > 5).length;
  });
  expect(travelled).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test("meminjam motor yang terparkir, mengendarainya, lalu turun", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  await expect.poll(() => page.evaluate(() => window.__surabaya.session.available.has("motor") && window.__surabaya.session.traffic!.parked.some((a) => a.kind === "motor")), { timeout: 40_000 }).toBe(true);
  await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe("foot");
  await page.evaluate(() => {
    const { session } = window.__surabaya;
    const { x, z } = session.viewer;
    const motor = session.traffic!.parked.filter((a) => a.kind === "motor").sort((a, b) => Math.hypot(a.current.x - x, a.current.z - z) - Math.hypot(b.current.x - x, b.current.z - z))[0];
    // Berdiri di sisi kiri motor, tempat orang naik.
    session.player.walker.place(motor.current.x + Math.cos(motor.yaw) * 0.95, motor.current.y + 0.05, motor.current.z - Math.sin(motor.yaw) * 0.95, motor.yaw);
  });
  await expect(page.getByTestId("prompts")).toContainText("Pinjam motor");
  await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe("car");
  expect(await page.evaluate(() => window.__surabaya.session.car.spec.kind)).toBe("motor");
  await page.evaluate(() => {
    const { session } = window.__surabaya;
    const { x, z } = session.pose;
    (session as unknown as { teleport(p: unknown): void }).teleport(session.graph.poseOnRoad(x, z));
  });
  await page.keyboard.down("KeyW");
  await expect.poll(() => speed(page), { timeout: 15_000 }).toBeGreaterThan(4);
  await page.keyboard.up("KeyW");
  await page.keyboard.press("KeyF");
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe("foot");
  expect(errors).toEqual([]);
});

test("jam dan cuaca mengikuti laporan langsung, dan bisa dipilih sendiri", async ({ page }) => {
  await steady(page, { ...CLEAR, label: "Hujan ringan", clouds: 0.9, rain: 0.35, temperature: 26 });
  await light(page);
  await page.goto("/play?uji");
  await phase(page, "driving");
  const clock = page.getByTestId("clock");
  await expect(clock).toContainText("Hujan ringan 26°");
  const now = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const shown = (await clock.innerText()).slice(0, 5);
  expect([now.format(Date.now()), now.format(Date.now() - 60_000)].map((t) => t.replace(":", "."))).toContain(shown);
  expect(await page.evaluate(() => window.__surabaya.session.env.wet)).toBeGreaterThan(0.4);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Cuaca: BMKG")).toBeVisible();
  await page.getByRole("button", { name: "Pengaturan" }).click();
  await page.getByText("Malam", { exact: true }).click();
  await page.getByText("Cerah", { exact: true }).click();
  await page.getByRole("button", { name: "Selesai" }).click();
  await page.getByRole("button", { name: "Lanjutkan" }).click();
  await expect(clock).toContainText("19.30");
  await expect(clock).toContainText("Cerah");
  expect(await page.evaluate(() => window.__surabaya.session.env.night)).toBeGreaterThan(0.9);
});

test("permainan tetap jalan bila layanan cuaca rusak", async ({ page }) => {
  await steady(page, null);
  await light(page);
  await page.goto("/play?uji");
  await phase(page, "driving");
  await expect(page.getByTestId("clock")).toContainText("Cerah");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Cuaca:")).toHaveCount(0);
});

test("narik: ambil pesanan, antar, dibayar, dan tercatat", async ({ page }) => {
  const errors = watchErrors(page);
  await openPlay(page);
  await page.keyboard.press("KeyJ");
  const panel = page.getByTestId("job");
  await expect(panel).toContainText("Ambil");
  const park = () =>
    page.evaluate(() => {
      const { session } = window.__surabaya;
      const { kerb } = session.jobs!.target!;
      const pose = session.graph.poseOnRoad(kerb.x, kerb.z)!;
      (session as unknown as { teleport(p: unknown): void }).teleport({ ...pose, x: kerb.x, z: kerb.z });
    });
  await park();
  await expect(panel).toContainText("Antar", { timeout: 15_000 });
  await park();
  // Hasilnya tampil sebentar di tempat yang sama, lalu hilang.
  await expect(page.getByTestId("job-note")).toContainText("+Rp", { timeout: 15_000 });
  await expect(page.getByTestId("job-note")).toHaveCount(0, { timeout: 8_000 });
  await page.keyboard.press("KeyJ");
  await expect(page.getByTestId("job-note")).toHaveText("Berhenti narik");
  await expect(panel).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ledger")).toContainText("1 pesanan");
  expect(errors).toEqual([]);
});
