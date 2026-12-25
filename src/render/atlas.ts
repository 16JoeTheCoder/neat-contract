import { ImageSource, Rectangle, Texture } from 'pixi.js';
import type { AtlasEntry, AtlasManifest, AtlasPart, Pt } from '../shared/atlas';
import { placeholderPart } from './placeholder';

export interface Part {
  tex: Texture;
  ax: number; ay: number;   // anchor, 0..1
  sx: number; sy: number;   // world units (UNIT per metre) per texel
  end: Pt; muzzle: Pt[]; nozzle: Pt[];
}
export const UNIT = 96; // world container units per metre

export interface Atlas { part(moduleId: string, part: AtlasPart, team: number, facing: 1 | -1): Part }

const toPart = (tex: Texture, e: Pick<AtlasEntry, 'pivot' | 'size' | 'end' | 'muzzle' | 'nozzle'>): Part => ({
  tex, ax: e.pivot.x / tex.width, ay: e.pivot.y / tex.height,
  sx: (e.size.w * UNIT) / tex.width, sy: (e.size.h * UNIT) / tex.height,
  end: e.end ?? { x: 0, y: -1 }, muzzle: e.muzzle ?? [], nozzle: e.nozzle ?? [],
});

export const canvasTexture = (canvas: HTMLCanvasElement, opts: { repeat?: boolean; mip?: boolean } = {}) =>
  new Texture({ source: new ImageSource({
    resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: opts.mip ?? true, mipmapFilter: 'linear',
    addressMode: opts.repeat ? 'repeat' : 'clamp-to-edge',
  }) });

async function loadManifest(base: string): Promise<{ manifest: AtlasManifest; pages: (ImageSource | null)[] } | null> {
  try {
    const res = await fetch(`${base}atlas.json`, { cache: 'no-cache' });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
    const manifest = (await res.json()) as AtlasManifest;
    const pages = await Promise.all(manifest.pages.map(async (name) => {
      const r = await fetch(base + name, { cache: 'no-cache' });
      if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) return null;
      const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'premultiply' });
      return new ImageSource({ resource: bmp, scaleMode: 'linear', autoGenerateMipmaps: true, mipmapFilter: 'linear', alphaMode: 'premultiplied-alpha' });
    }));
    return { manifest, pages };
  } catch (err) {
    console.warn('atlas unreadable, using placeholders', err);
    return null;
  }
}

export async function loadAtlas(): Promise<Atlas> {
  const loaded = await loadManifest(`${import.meta.env.BASE_URL}atlas/`);
  const cache = new Map<string, Part>();
  const entries = new Map<string, AtlasEntry>();
  for (const e of loaded?.manifest.entries ?? []) entries.set(`${e.moduleId}|${e.part}|${e.team}|${e.facing}`, e);
  return {
    part(moduleId, part, team, facing) {
      const key = `${moduleId}|${part}|${team & 1}|${facing}`;
      let p = cache.get(key);
      if (p) return p;
      const e = entries.get(key), source = e && loaded!.pages[e.page];
      if (e && source) p = toPart(new Texture({ source, frame: new Rectangle(e.frame.x, e.frame.y, e.frame.w, e.frame.h) }), e);
      else {
        const ph = placeholderPart(moduleId, part, team & 1, facing);
        p = toPart(canvasTexture(ph.canvas), ph);
      }
      cache.set(key, p);
      return p;
    },
  };
}
