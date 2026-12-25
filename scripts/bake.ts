import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import type { AtlasEntry, AtlasManifest, AtlasPart } from '../src/shared/atlas';
import { MODULES } from '../src/shared/catalog';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'public/atlas');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const only = arg('--only');
const sheet = arg('--sheet'); // also write art3d/debug/<name>.png
const sheetOpts = JSON.parse(arg('--sheet-opts') ?? '{}');
if (only && !MODULES.some((m) => m.id === only)) throw new Error(`Unknown module: ${only}`);

interface Baked { manifest: AtlasManifest; images: { url: string; w: number; h: number }[] }
interface PageApi {
  ready?: boolean;
  init(): Promise<void>;
  bakeModule(id: string): void;
  seedSprites(m: AtlasManifest, urls: string[]): Promise<void>;
  pack(): Baked;
  drawSheet(m: AtlasManifest, urls: string[], opts: unknown): Promise<string>;
}
type W = typeof globalThis & PageApi;
const bytes = (url: string) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

function check(m: AtlasManifest, images: Baked['images'], total: number) {
  for (const spec of MODULES) {
    const parts: AtlasPart[] = spec.id === 'legs_skid' ? ['foot'] : spec.socket === 'legs' ? ['thigh', 'shin', 'foot'] : [spec.socket];
    for (const part of parts) for (const team of [0, 1]) for (const facing of [1, -1]) {
      const e: AtlasEntry | undefined = m.entries.find((x) => x.moduleId === spec.id && x.part === part && x.team === team && x.facing === facing);
      const tag = `${spec.id}/${part}/${team}/${facing}`;
      if (!e) throw new Error(`Missing entry ${tag}`);
      const p = images[e.page], f = e.frame;
      if (!p || f.x < 0 || f.y < 0 || f.w <= 0 || f.h <= 0 || f.x + f.w > p.w || f.y + f.h > p.h || p.w > 2048 || p.h > 2048) throw new Error(`Out of page bounds: ${tag}`);
      if (spec.socket === 'weapon' && !e.muzzle?.length) throw new Error(`No muzzle: ${tag}`);
      if (spec.socket === 'thruster' && !e.nozzle?.length) throw new Error(`No nozzle: ${tag}`);
    }
  }
  if (total > 6 * 1024 * 1024) throw new Error(`Atlas is ${total} bytes, over 6 MB`);
}

const t0 = Date.now();
const cacheDir = await mkdtemp(join(tmpdir(), 'bake-vite-'));
const server = await createServer({
  configFile: false, root: join(root, 'art3d'), cacheDir, logLevel: 'error',
  server: { port: 5287, strictPort: false, hmr: false, watch: null, fs: { allow: [root] } },
  optimizeDeps: { include: ['three'] },
});
await server.listen();
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.waitForFunction(() => (globalThis as W).ready);
  await page.evaluate(() => (globalThis as W).init());

  if (only) {
    const old = JSON.parse(await readFile(join(out, 'atlas.json'), 'utf8')) as AtlasManifest;
    const urls = await Promise.all(old.pages.map(async (p) => `data:image/webp;base64,${(await readFile(join(out, p))).toString('base64')}`));
    await page.evaluate(([m, u]) => (globalThis as W).seedSprites(m, u), [old, urls] as const);
  }
  for (const m of MODULES) {
    if (only && m.id !== only) continue;
    await page.evaluate((id) => (globalThis as W).bakeModule(id), m.id);
    console.log(`baked ${m.id} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
  const { manifest, images } = await page.evaluate(() => (globalThis as W).pack());
  const json = JSON.stringify(manifest);
  const files = images.map((im) => bytes(im.url));
  const total = files.reduce((a, b) => a + b.length, Buffer.byteLength(json));
  check(manifest, images, total);

  await mkdir(out, { recursive: true });
  for (const f of await readdir(out)) await rm(join(out, f), { recursive: true });
  for (const [i, f] of files.entries()) await writeFile(join(out, manifest.pages[i]!), f);
  await writeFile(join(out, 'atlas.json'), json);
  console.log(`${manifest.entries.length} entries, pages ${images.map((i) => `${i.w}x${i.h}`).join(' ')}, ${(total / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  if (sheet) {
    const png = await page.evaluate(([m, u, o]) => (globalThis as W).drawSheet(m, u, o), [manifest, images.map((i) => i.url), sheetOpts] as const);
    await mkdir(join(root, 'art3d/debug'), { recursive: true });
    const file = join(root, `art3d/debug/${sheet}.png`);
    await writeFile(file, bytes(png));
    console.log(`sheet ${file} (${((await stat(file)).size / 1024).toFixed(0)} KB)`);
  }
} finally {
  await browser.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
