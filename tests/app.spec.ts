import { expect, test, type Page } from '@playwright/test';

type Snap = any; // window.__sim snapshot (dev only); typed loosely to keep the test lean

const snap = (page: Page): Promise<Snap> => page.evaluate(() => (window as any).__sim.getSnapshot());
const sim = (page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as any).__sim[f](...a), [fn, args] as const);

/** Loads the app and records console errors and uncaught exceptions from the first paint on. */
async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__sim?.getSnapshot().mechs.length > 0, null, { timeout: 30_000 });
  return errors;
}

/** Distinct colours in a PNG screenshot, decoded in the page (no extra dependencies). */
async function distinctColours(page: Page): Promise<number> {
  const png = await page.locator('#stage').screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 16) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return seen.size;
  }, png.toString('base64'));
}

/** Frames per second over `ms`, counted with requestAnimationFrame in the page. */
const measureFps = (page: Page, ms: number) => page.evaluate((ms) => new Promise<number>((done) => {
  let n = 0; const t0 = performance.now();
  const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else done(n / ((performance.now() - t0) / 1000)); };
  requestAnimationFrame(f);
}), ms);

test('boots with no console errors, the real sim and a non-blank canvas', async ({ page }) => {
  const errors = await open(page);
  await page.waitForTimeout(2000);
  expect((await snap(page)).isMock).toBe(false);
  expect(await distinctColours(page)).toBeGreaterThan(200);
  expect(errors).toEqual([]);
});

test('32 pop at 10x runs 300+ ticks with finite state and debris <= 40 per world', async ({ page }) => {
  await open(page);
  await page.getByTestId('pop-32').click();
  await page.getByTestId('speed-1').click();
  const fps1 = await measureFps(page, 3000);
  await page.getByTestId('speed-10').click();

  let counted = 0, last = -1, maxDebris = 0, nonFinite = 0, pop = 0;
  const t0 = Date.now();
  let fps10 = 0;
  const fpsP = measureFps(page, 3000).then((f) => { fps10 = f; });
  while (counted < 300 && Date.now() - t0 < 50_000) {
    const s = await snap(page);
    // Ticks restart with each generation, so a drop in tick starts a new count.
    if (last >= 0 && s.tick > last) counted += s.tick - last;
    last = s.tick;
    const perWorld = new Map<number, number>();
    for (const d of s.debris) perWorld.set(d.matchId, (perWorld.get(d.matchId) ?? 0) + 1);
    maxDebris = Math.max(maxDebris, ...perWorld.values(), 0);
    nonFinite = s.nonFiniteCount;
    pop = s.settings.popSize;
    await page.waitForTimeout(100);
  }
  await fpsP;
  console.log(`FPS 1x=${fps1.toFixed(1)} 10x=${fps10.toFixed(1)} (32 pop) ticks counted=${counted}`);
  expect(pop).toBe(32);
  expect(counted).toBeGreaterThanOrEqual(300);
  expect(nonFinite).toBe(0);
  expect(maxDebris).toBeLessThanOrEqual(40);
});

test('editor swap to RAILGUN, ARMOR 1.4 and DEPLOY A changes mass, cost and the live mech', async ({ page }) => {
  await open(page);
  const stat = (id: string) => page.getByTestId(`stat-${id}`).locator('.num').textContent().then((t) => parseFloat((t ?? '').replace(/[^0-9.]/g, '')));
  await page.getByTestId('editor-open').click();
  const before = { mass: await stat('mass'), cost: await stat('cost') };
  await page.getByTestId('tab-weapon').click();
  await page.getByTestId('wpn-wpn_rail').click();
  await page.getByTestId('slider-armor').fill('1.4');
  const after = { mass: await stat('mass'), cost: await stat('cost') };
  expect(after.mass).not.toBe(before.mass);
  expect(after.cost).not.toBe(before.cost);

  await page.getByTestId('deploy-a').click();
  await expect(page.locator('output.status')).toHaveText('DEPLOYED A');
  await expect.poll(async () => (await snap(page)).mechs.some((m: any) =>
    m.team === 0 && Math.abs(m.tuning.armorPlating - 1.4) < 1e-6 && m.modules.some((x: any) => x.moduleId === 'wpn_rail')),
  { timeout: 20_000 }).toBe(true);
});

test('debug leg damage makes a crawling wreck that still fires; torso damage kills', async ({ page }) => {
  await open(page);
  await sim(page, 'setMode', 'SHOWDOWN_2C');
  const firing = (s: Snap) => s.mechs.find((m: any) => m.team === 0 && m.isAlive && m.shotsFired > 0);
  await expect.poll(async () => !!firing(await snap(page)), { timeout: 60_000 }).toBe(true);
  const id: number = firing(await snap(page)).id;
  const mech = async () => (await snap(page)).mechs.find((m: any) => m.id === id);

  await sim(page, 'debugDamage', id, 'legs', 1e4);
  await expect.poll(async () => (await mech())?.isCrawlingWreck, { timeout: 15_000 }).toBe(true);
  expect((await mech()).isAlive).toBe(true);
  const shots = (await mech()).shotsFired;
  await expect.poll(async () => (await mech())?.shotsFired, { timeout: 30_000 }).toBeGreaterThan(shots);

  await sim(page, 'debugDamage', id, 'torso', 1e4);
  await expect.poll(async () => (await mech())?.isAlive, { timeout: 15_000 }).toBe(false);
});

test('Tab takes the focus mech, D moves it and Tab gives control back', async ({ page }) => {
  await open(page);
  const pilot = async () => (await snap(page)).mechs.find((m: any) => m.isManualPilot);

  await page.keyboard.press('Tab');
  await expect.poll(async () => !!(await pilot()), { timeout: 10_000 }).toBe(true);
  const x0 = (await pilot()).x;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(150);
  expect((await pilot())?.x - x0).toBeGreaterThan(0.5);

  await page.keyboard.press('Tab');
  await expect.poll(async () => !!(await pilot()), { timeout: 10_000 }).toBe(false);
});
