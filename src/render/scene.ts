import { Container, Graphics, Sprite, Texture, TilingSprite } from 'pixi.js';
import { BOUNDS, CATWALKS, type BoxDef } from '../shared/catalog';
import { ARENA_WIDTH_M, type CoverSnapshot } from '../shared/contracts';
import { UNIT, canvasTexture } from './atlas';
import type { Camera } from './camera';
import { wx, wy } from './mech';
import { createRng } from '../shared/rng';

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return c;
}

const gradient = (stops: [number, string][]) => canvasTexture(canvas(4, 256, (g) => {
  const q = g.createLinearGradient(0, 0, 0, 256);
  for (const [p, c] of stops) q.addColorStop(p, c);
  g.fillStyle = q; g.fillRect(0, 0, 4, 256);
}), { mip: false });

const SKY_W = 1024, SKY_H = 512;
function skyline(seed: number, color: string, minH: number, maxH: number, lit: number, winAlpha: number) {
  const R = createRng(seed).next;
  return canvasTexture(canvas(SKY_W, SKY_H, (g) => {
    let x = 0;
    while (x < SKY_W) {
      const w = Math.min(SKY_W - x, 36 + Math.floor(R() * 56));
      const h = Math.floor(minH + R() * (maxH - minH));
      g.fillStyle = color;
      g.fillRect(x, SKY_H - h, w - (R() < 0.3 ? 4 : 0), h);
      if (R() < 0.35) g.fillRect(x + w * 0.25, SKY_H - h - 14 - R() * 16, w * 0.4, 32);
      for (let yy = SKY_H - h + 8; yy < SKY_H - 6; yy += 9) {
        for (let xx = x + 5; xx < x + w - 8; xx += 8) {
          if (R() < lit) { g.fillStyle = R() < 0.82 ? `rgba(226,172,92,${winAlpha})` : `rgba(140,200,230,${winAlpha})`; g.fillRect(xx, yy, 2, 3); }
        }
      }
      x += w;
    }
  }), { repeat: true });
}

const rainTexture = () => {
  const R = createRng(99).next;
  return canvasTexture(canvas(512, 512, (g) => {
    g.lineWidth = 1;
    for (let i = 0; i < 70; i++) {
      const x = R() * 512, y = R() * 512, l = 9 + R() * 14;
      g.strokeStyle = `rgba(170,205,230,${0.1 + R() * 0.16})`;
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox - l * 0.26, y + oy + l); g.stroke();
      }
    }
  }), { repeat: true, mip: false });
};

/** Bevelled steel slab: lit top edge, shaded underside, scuffs and a hazard corner. */
function plateTexture(w: number, h: number, seed: number, slots: (g: CanvasRenderingContext2D) => void) {
  return canvasTexture(canvas(w, h, (g) => {
    const R = createRng(seed).next;
    const body = g.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, '#46535e'); body.addColorStop(0.55, '#36424c'); body.addColorStop(1, '#212a33');
    g.fillStyle = body; g.fillRect(0, 0, w, h);
    slots(g);
    for (let i = 0; i < (w * h) / 420; i++) { // wear
      const x = R() * w, y = R() * h;
      g.strokeStyle = R() < 0.5 ? 'rgba(185,205,218,.16)' : 'rgba(6,10,14,.3)';
      g.lineWidth = 1 + R() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 22, y + (R() - 0.5) * 5); g.stroke();
    }
    for (let i = 0; i < w / 60; i++) { // rain streaks
      g.fillStyle = 'rgba(8,13,18,.22)'; g.fillRect(R() * w, 9, 2 + R() * 4, h * (0.25 + R() * 0.5));
    }
    g.save(); g.beginPath(); g.moveTo(4, h - 8); g.lineTo(4, h - 38); g.lineTo(34, h - 8); g.clip();
    g.fillStyle = '#a68219'; g.fillRect(0, h - 40, 40, 40);
    g.strokeStyle = '#171a17'; g.lineWidth = 6;
    for (let i = -3; i < 5; i++) { g.beginPath(); g.moveTo(i * 13, h); g.lineTo(i * 13 + 40, h - 40); g.stroke(); }
    g.restore();
    g.fillStyle = '#93a8b6'; g.fillRect(3, 2, w - 6, 4);
    g.fillStyle = '#5f717e'; g.fillRect(3, 6, w - 6, 4);
    g.fillStyle = 'rgba(160,185,200,.22)'; g.fillRect(2, 8, 4, h - 16);
    g.fillStyle = 'rgba(5,9,12,.45)'; g.fillRect(w - 7, 8, 5, h - 14);
    g.fillStyle = '#10171d'; g.fillRect(2, h - 9, w - 4, 7);
    g.strokeStyle = '#0d1318'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    for (const x of [14, w - 14]) for (const y of [18, h - 18]) {
      g.fillStyle = '#141c23'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
      g.fillStyle = '#7f929f'; g.beginPath(); g.arc(x - 1, y - 1, 2, 0, 7); g.fill();
    }
  }));
}

function recess(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#1a232b'; g.fillRect(x, y, w, h);
  g.fillStyle = '#0c1217'; g.fillRect(x, y, w, 5); g.fillRect(x, y, 4, h);
  g.fillStyle = '#566774'; g.fillRect(x, y + h - 3, w, 3);
}

export class Scene {
  /** Screen space, behind the world. */
  readonly back = new Container();
  /** World space: floor, then reflections, then solids. */
  readonly ground = new Container();
  readonly solids = new Container();
  readonly reflections = new Container();
  /** Screen space, over the world. */
  readonly front = new Container();

  private sky = new Sprite(gradient([[0, '#070d15'], [0.55, '#132431'], [1, '#26414f']]));
  private farL = new TilingSprite({ texture: skyline(5, '#1a2c3a', 120, 400, 0.05, 0.5), width: 1, height: SKY_H });
  private nearL = new TilingSprite({ texture: skyline(11, '#101e29', 60, 270, 0.09, 0.85), width: 1, height: SKY_H });
  private rain = new TilingSprite({ texture: rainTexture(), width: 1, height: 1 });
  private coverTex = plateTexture(220, 160, 3, (g) => { for (const x of [52, 134]) recess(g, x, 24, 34, 112); });
  private crackTex = canvasTexture(canvas(220, 160, (g) => {
    g.strokeStyle = '#080c10'; g.lineWidth = 4; g.lineJoin = 'round';
    for (const path of [[[20, 0], [62, 46], [48, 70], [96, 104], [90, 160]], [[220, 38], [170, 62], [178, 92], [132, 118]], [[62, 46], [112, 34], [140, 56]]]) {
      g.beginPath(); path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
    g.fillStyle = 'rgba(5,8,10,.55)'; g.beginPath(); g.moveTo(220, 0); g.lineTo(186, 0); g.lineTo(198, 18); g.lineTo(220, 26); g.fill();
  }));
  private covers: { root: Container; body: Sprite; crack: Sprite }[] = [];

  constructor() {
    this.back.addChild(this.sky, this.farL, this.nearL);
    this.front.addChild(this.rain);
    this.buildGround();
  }

  private buildGround() {
    const left = wx(-40), width = wx(ARENA_WIDTH_M + 80), floor = wy(0);
    const base = new Sprite(gradient([[0, 'rgba(18,30,39,1)'], [0.12, 'rgba(15,24,32,1)'], [1, 'rgba(11,17,23,1)']]));
    base.position.set(left, floor); base.setSize(width, 30 * UNIT);
    const hazard = new TilingSprite({ texture: canvasTexture(canvas(64, 32, (g) => {
      g.fillStyle = '#1a1c18'; g.fillRect(0, 0, 64, 32);
      g.fillStyle = '#c99a1c';
      for (const x of [-64, 0, 64]) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 30, 32); g.lineTo(x + 52, 0); g.lineTo(x + 22, 0); g.fill(); }
    }), { repeat: true }), width, height: 0.22 * UNIT });
    hazard.tileScale.set((0.8 * UNIT) / 64, (0.22 * UNIT) / 32);
    hazard.position.set(left, floor + 0.07 * UNIT);
    const line = new Sprite(Texture.WHITE);
    line.tint = 0x5b7787; line.position.set(left, floor); line.setSize(width, 0.07 * UNIT);
    this.ground.addChild(base);
    // fade laid over the reflections
    const fade = new Sprite(gradient([[0, 'rgba(13,21,28,0.12)'], [0.11, 'rgba(12,19,26,0.75)'], [0.27, 'rgba(11,17,23,1)'], [1, 'rgba(11,17,23,1)']]));
    fade.position.set(left, floor); fade.setSize(width, 30 * UNIT);
    const top = new Container();
    top.addChild(fade, hazard, line);

    const statics = new Graphics();
    for (const b of BOUNDS.slice(2)) { // side walls
      const inner = b.x < 0 ? b.x + b.hw : b.x - b.hw;
      const x = b.x < 0 ? inner - 6 : inner;
      statics.rect(wx(x), wy(34), 6 * UNIT, 34 * UNIT).fill(0x0a1117);
      statics.rect(wx(b.x < 0 ? inner - 0.12 : inner), wy(34), 0.12 * UNIT, 34 * UNIT).fill(0x2c4752);
      for (let y = 1; y < 30; y += 3) statics.rect(wx(b.x < 0 ? inner - 0.9 : inner + 0.4), wy(y + 1.6), 0.5 * UNIT, 1.6 * UNIT).fill(0x141f27);
    }
    this.solids.addChild(top, statics);
    this.ground.addChild(this.reflections);
    for (const b of CATWALKS) this.solids.addChild(this.catwalk(b));
  }

  private catwalk(b: BoxDef) {
    const w = 2 * b.hw, h = 2 * b.hh, px = 100; // texels per metre
    const tex = plateTexture(Math.round(w * px), Math.round(h * px), 17 + b.x, (g) => {
      const n = Math.floor(w / 0.85), pitch = (w * px) / n;
      for (let i = 0; i < n; i++) recess(g, i * pitch + pitch * 0.22, 15, pitch * 0.56, h * px - 30);
    });
    const root = new Container(), s = new Sprite(tex), shade = new Sprite(Texture.WHITE);
    s.position.set(wx(b.x - b.hw), wy(b.y + b.hh)); s.setSize(w * UNIT, h * UNIT);
    shade.tint = 0x05090d; shade.alpha = 0.35;
    shade.position.set(wx(b.x - b.hw) + 0.15 * UNIT, wy(b.y - b.hh)); shade.setSize((w - 0.3) * UNIT, 0.14 * UNIT);
    root.addChild(shade, s);
    return root;
  }

  drawCovers(list: CoverSnapshot[], focus: number, layer: Container) {
    while (this.covers.length < list.length) {
      const body = new Sprite(this.coverTex), crack = new Sprite(this.crackTex), root = new Container();
      body.anchor.set(0.5); crack.anchor.set(0.5);
      root.addChild(body, crack);
      layer.addChild(root);
      this.covers.push({ root, body, crack });
    }
    this.covers.forEach((v, i) => {
      const c = list[i];
      v.root.visible = !!c;
      if (!c) return;
      v.root.position.set(wx(c.x), wy(c.y));
      v.root.rotation = -c.angle;
      v.body.setSize(c.w * UNIT, c.h * UNIT); v.crack.setSize(c.w * UNIT, c.h * UNIT);
      v.crack.visible = c.hpRatio < 0.5;
      v.root.alpha = c.matchId === focus ? 1 : 0.14;
      v.body.tint = c.hpRatio < 0.5 ? 0xc4c4c4 : 0xffffff;
    });
  }

  update(cam: Camera, time: number, rain: boolean) {
    const { w, h } = cam;
    const floor = cam.floorY;
    this.sky.setSize(w, Math.max(h, floor));
    this.sky.y = Math.min(0, floor - h);
    // skyline: parallax in x, grows slowly with zoom, sits on the horizon
    const k = Math.max(0.3, Math.min(1.5, (h / 900) * cam.zoom ** 0.45 * 0.78));
    for (const [layer, depth, mult] of [[this.farL, 0.22, 1.05], [this.nearL, 0.45, 0.92]] as const) {
      const s = k * mult;
      layer.width = w; layer.height = SKY_H * s;
      layer.y = floor - SKY_H * s;
      layer.tileScale.set(s);
      layer.tilePosition.set(w / 2 - cam.cx * cam.scale * depth, 0);
    }
    this.rain.visible = rain;
    if (rain) {
      this.rain.width = w; this.rain.height = h;
      this.rain.tilePosition.set((-time * 170) % 512, (time * 650) % 512);
    }
  }
}
