import { expect, test, type Page } from '@playwright/test';
import { getModule } from '../src/shared/catalog';
import { createLegState, legPose, type LegInput, type LegState } from '../src/render/anim';

const WALK = { legs_biped: 9.5, legs_heavy: 5.2 } as const;
const DT = 1 / 60;

/** Body rests on the ground: torso centre placed so the sole sits at y = 0. */
function setup(legsId: keyof typeof WALK) {
  const torsoHalfH = getModule('torso_mid').halfH;
  const s0 = createLegState(legsId, torsoHalfH);
  const y = s0.cfg.sole - s0.cfg.footH;
  return { s0, y };
}

function run(legsId: keyof typeof WALK, seconds: number, inputFor: (t: number, x: number) => Partial<LegInput>) {
  const { s0, y } = setup(legsId);
  const frames: LegState[] = [];
  let s = s0, x = 0;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const t = i * DT;
    const extra = inputFor(t, x);
    const input: LegInput = { x, y, vx: WALK[legsId], grounded: true, angle: 0, facing: 1, ...extra };
    s = legPose(s, input, DT);
    frames.push(s);
    x += (extra.vx ?? WALK[legsId]) * DT;
  }
  return frames;
}

test.describe('legPose', () => {
  for (const legsId of ['legs_biped', 'legs_heavy'] as const) {
    test(`${legsId}: outputs finite, bone lengths constant, planted feet hold, both legs step`, () => {
      const { s0 } = setup(legsId);
      const { thigh, shin } = s0.cfg;
      const frames = run(legsId, 5, () => ({}));
      const anchor = frames[0].legs.map(() => 0);
      const planted = frames[0].legs.map(() => false);
      let maxDrift = 0;
      for (const f of frames) {
        f.legs.forEach((l, i) => {
          for (const v of [l.hipX, l.hipY, l.kneeX, l.kneeY, l.ankleX, l.ankleY, l.x, l.y, l.footAngle]) expect(Number.isFinite(v)).toBe(true);
          expect(Math.hypot(l.kneeX - l.hipX, l.kneeY - l.hipY)).toBeCloseTo(thigh, 4);
          expect(Math.hypot(l.ankleX - l.kneeX, l.ankleY - l.kneeY)).toBeCloseTo(shin, 4);
          if (l.planted) {
            if (!planted[i]) { planted[i] = true; anchor[i] = l.x; }
            maxDrift = Math.max(maxDrift, Math.abs(l.x - anchor[i]));
          } else planted[i] = false;
        });
      }
      expect(maxDrift).toBeLessThan(0.1);
      const last = frames[frames.length - 1].legs;
      last.forEach((l) => expect(l.steps).toBeGreaterThanOrEqual(2));
    });

    test(`${legsId}: airborne legs tuck, clear of the ground`, () => {
      const { s0, y } = setup(legsId);
      const ground = y - s0.cfg.sole + s0.cfg.footH;
      // Grounded for 1 s, then airborne for 1 s with a rising body.
      const frames = run(legsId, 2, (t) => (t < 1 ? {} : { grounded: false, vx: 0 }));
      const tucked = frames.slice(Math.round(1.3 / DT));
      for (const f of tucked) {
        f.legs.forEach((l) => {
          expect(l.planted).toBe(false);
          expect(l.ankleY).toBeGreaterThan(ground + 0.1);
        });
      }
    });
  }
});

/** Renderer output as PNG; the sim is paused so only the camera changes between shots. */
const shot = (page: Page) => page.locator('#stage').screenshot();

test('wheel zoom in, zoom out and F follow change the renderer output without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__sim?.getSnapshot().mechs.length > 0, null, { timeout: 30_000 });
  await page.evaluate(() => (window as any).__sim.setPaused(true));
  await page.waitForTimeout(1500);

  const box = await page.locator('#stage').boundingBox();
  const cx = box!.x + box!.width / 2, cy = box!.y + box!.height / 2;
  await page.mouse.move(cx, cy);
  const s0 = await shot(page);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(1200);
  const s1 = await shot(page);
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(1200);
  const s2 = await shot(page);
  expect(Buffer.compare(s0, s1)).not.toBe(0);
  expect(Buffer.compare(s1, s2)).not.toBe(0);

  // Pan away with a right-button drag, then F resumes follow.
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(800);
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 250, cy + 120, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(1200);
  const panned = await shot(page);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(1200);
  const followed = await shot(page);
  expect(Buffer.compare(panned, followed)).not.toBe(0);

  expect(errors).toEqual([]);
});
