import { Container, Sprite, type Texture } from 'pixi.js';
import { UNIT, canvasTexture } from './atlas';
import { wx, wy } from './mech';

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return canvasTexture(c);
}
function radial(size: number, stops: [number, string][]) {
  return tex(size, size, (g) => {
    const h = size / 2, q = g.createRadialGradient(h, h, 0, h, h, h);
    for (const [p, c] of stops) q.addColorStop(p, c);
    g.fillStyle = q; g.fillRect(0, 0, size, size);
  });
}

export function fxTextures() {
  return {
    glow: radial(128, [[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,.55)'], [0.55, 'rgba(255,255,255,.14)'], [1, 'rgba(255,255,255,0)']]),
    smoke: radial(64, [[0, 'rgba(255,255,255,.7)'], [0.6, 'rgba(255,255,255,.3)'], [1, 'rgba(255,255,255,0)']]),
    // bright head at the right end, tail fading to the left
    streak: tex(64, 8, (g) => {
      const q = g.createLinearGradient(0, 0, 64, 0);
      q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.6, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = q; g.beginPath(); g.ellipse(32, 4, 32, 2.6, 0, 0, 7); g.fill();
    }),
    beam: tex(8, 64, (g) => {
      const q = g.createLinearGradient(0, 0, 0, 64);
      q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.35, 'rgba(255,255,255,.35)'); q.addColorStop(0.5, 'rgba(255,255,255,1)');
      q.addColorStop(0.65, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = q; g.fillRect(0, 0, 8, 64);
    }),
    flame: tex(128, 48, (g) => {
      for (const [len, half, a] of [[124, 22, 0.35], [92, 15, 0.6], [52, 8, 1]]) {
        const q = g.createLinearGradient(4, 0, len, 0);
        q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = q; g.beginPath(); g.moveTo(4, 24 - half * 0.7); g.quadraticCurveTo(len * 0.45, 24 - half, len, 24); g.quadraticCurveTo(len * 0.45, 24 + half, 4, 24 + half * 0.7); g.fill();
      }
    }),
    arc: tex(128, 128, (g) => {
      for (let i = 0; i < 6; i++) {
        g.strokeStyle = `rgba(255,255,255,${0.16 + i * 0.14})`; g.lineWidth = 14 - i * 2.2; g.lineCap = 'round';
        g.beginPath(); g.arc(64, 64, 54, -1.1 + i * 0.16, 1.1); g.stroke();
      }
    }),
    missile: tex(56, 20, (g) => {
      g.fillStyle = '#56616c'; g.beginPath(); g.moveTo(2, 1); g.lineTo(16, 7); g.lineTo(16, 13); g.lineTo(2, 19); g.fill();
      g.fillStyle = '#cfd8e0'; g.fillRect(8, 6, 34, 8);
      g.fillStyle = '#e0583c'; g.beginPath(); g.moveTo(42, 6); g.quadraticCurveTo(55, 10, 42, 14); g.fill();
    }),
    chunk: tex(16, 12, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(1, 3); g.lineTo(12, 1); g.lineTo(15, 9); g.lineTo(5, 11); g.fill(); }),
  };
}
export type FxTextures = ReturnType<typeof fxTextures>;

interface P {
  s: Sprite; life: number; max: number;
  x: number; y: number; vx: number; vy: number; grav: number; drag: number;
  w: number; h: number; grow: number; alpha: number; align: boolean; spin: number;
}
export interface Spawn {
  tex: Texture; x: number; y: number; w: number; h?: number; life: number;
  vx?: number; vy?: number; grav?: number; drag?: number; grow?: number; alpha?: number; rot?: number; tint?: number;
  add?: boolean; align?: boolean; spin?: number; anchorX?: number;
}

const MAX = 700;

/** Pooled particles in world metres. */
export class Fx {
  readonly layer = new Container();
  private live: P[] = [];
  private free: P[] = [];
  micro = true;

  constructor(readonly tex: FxTextures) {}

  spawn(o: Spawn) {
    let p = this.free.pop();
    if (!p) {
      if (this.live.length >= MAX) p = this.live.shift()!;
      else {
        p = { s: new Sprite(), life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, grav: 0, drag: 0, w: 1, h: 1, grow: 0, alpha: 1, align: false, spin: 0 };
        this.layer.addChild(p.s);
      }
    }
    p.x = o.x; p.y = o.y; p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.grav = o.grav ?? 0; p.drag = o.drag ?? 0;
    p.w = o.w; p.h = o.h ?? o.w; p.grow = o.grow ?? 0; p.alpha = o.alpha ?? 1; p.align = !!o.align; p.spin = o.spin ?? 0;
    p.life = p.max = o.life;
    p.s.texture = o.tex; p.s.anchor.set(o.anchorX ?? 0.5, 0.5);
    p.s.tint = o.tint ?? 0xffffff; p.s.blendMode = o.add === false ? 'normal' : 'add';
    p.s.rotation = -(o.rot ?? 0); p.s.visible = true;
    this.live.push(p);
    this.apply(p);
  }

  private apply(p: P) {
    const k = p.life / p.max, g = 1 + p.grow * (1 - k);
    p.s.position.set(wx(p.x), wy(p.y));
    p.s.setSize(p.w * g * UNIT, p.h * g * UNIT);
    p.s.alpha = p.alpha * Math.min(1, k * 1.6);
    if (p.align) p.s.rotation = Math.atan2(-p.vy, p.vx);
  }

  update(dt: number) {
    let n = 0;
    for (const p of this.live) {
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; this.free.push(p); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.grav > 0 && p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.6; }
      if (p.spin) p.s.rotation += p.spin * dt;
      this.apply(p);
      this.live[n++] = p;
    }
    this.live.length = n;
  }

  clear() { for (const p of this.live) { p.s.visible = false; this.free.push(p); } this.live.length = 0; }

  private sparks(x: number, y: number, n: number, color: number, speed: number) {
    if (!this.micro) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random());
      this.spawn({ tex: this.tex.streak, x: x + Math.cos(a) * 0.15, y: y + Math.sin(a) * 0.15, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1.5,
        w: 0.3 + Math.random() * 0.75, h: 0.07, life: 0.14 + Math.random() * 0.28, grav: 9, drag: 3, align: true, tint: color });
    }
  }
  private flash(x: number, y: number, size: number, color: number, life: number, alpha = 1) {
    this.spawn({ tex: this.tex.glow, x, y, w: size, life, tint: color, alpha, grow: 0.25 });
  }
  smoke(x: number, y: number, size: number, tint = 0x5b6a75, alpha = 0.55) {
    this.spawn({ tex: this.tex.smoke, x: x + (Math.random() - 0.5) * 0.3, y, vx: (Math.random() - 0.3) * 0.7, vy: 0.9 + Math.random() * 0.8,
      w: size, grow: 1.6, life: 0.9 + Math.random() * 0.6, add: false, tint, alpha });
  }
  muzzle(x: number, y: number, angle: number, kind: string) {
    const c = Math.cos(angle), s = Math.sin(angle);
    if (kind === 'blade') return;
    const color = kind === 'railgun' ? 0x8fe8ff : 0xffb040;
    const size = kind === 'railgun' ? 2.8 : kind === 'missiles' ? 1.8 : 1.6;
    this.flash(x + c * 0.2, y + s * 0.2, size, color, 0.09);
    this.flash(x + c * 0.15, y + s * 0.15, size * 0.35, 0xffffff, 0.07);
    if (kind === 'autocannon') this.spawn({ tex: this.tex.flame, x, y, rot: angle, w: 0.9 + Math.random() * 0.4, h: 0.55, anchorX: 0.04, life: 0.05, tint: 0xffd070 });
    if (kind === 'missiles') for (let i = 0; i < 3; i++) this.smoke(x - c * 0.3, y - s * 0.3, 0.45);
    if (this.micro && kind !== 'missiles') for (let i = 0; i < 4; i++) {
      const a = angle + (Math.random() - 0.5) * 0.9, v = 6 + Math.random() * 8;
      this.spawn({ tex: this.tex.streak, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 0.55, h: 0.06, life: 0.09 + Math.random() * 0.08, align: true, tint: color });
    }
  }
  beam(x: number, y: number, x2: number, y2: number) {
    const len = Math.hypot(x2 - x, y2 - y), rot = Math.atan2(y2 - y, x2 - x);
    for (const [h, tint, a] of [[1.0, 0x1a7cff, 0.55], [0.42, 0x66e0ff, 0.95], [0.14, 0xffffff, 1]] as const) {
      this.spawn({ tex: this.tex.beam, x, y, w: len, h, rot, anchorX: 0, life: 0.3, tint, alpha: a });
    }
    this.flash(x, y, 2.4, 0x6fd8ff, 0.2);
    this.flash(x2, y2, 3, 0x6fd8ff, 0.25);
    this.sparks(x2, y2, 22, 0x9fefff, 9);
  }
  blade(x: number, y: number, angle: number, team: number) {
    this.spawn({ tex: this.tex.arc, x, y, w: 2.6, rot: angle, life: 0.16, tint: team ? 0x8fe8ff : 0xffc070, grow: 0.35 });
    this.flash(x + Math.cos(angle), y + Math.sin(angle), 1.6, team ? 0x46d6ff : 0xff9c3a, 0.12, 0.7);
  }
  hit(x: number, y: number, kind?: string) {
    const rail = kind === 'railgun', color = rail ? 0x9fefff : 0xffb040;
    this.flash(x, y, rail ? 2.6 : 1.5, color, 0.14);
    this.flash(x, y, 0.5, 0xffffff, 0.08);
    this.sparks(x, y, rail ? 20 : 9, color, 8);
  }
  shear(x: number, y: number) {
    this.flash(x, y, 2.4, 0xffa030, 0.2);
    this.sparks(x, y, 20, 0xffc860, 9);
    this.chunks(x, y, 6, 0x6d7883);
    for (let i = 0; i < 3; i++) this.smoke(x, y, 0.7);
  }
  chunks(x: number, y: number, n: number, tint: number) {
    for (let i = 0; i < n; i++) {
      this.spawn({ tex: this.tex.chunk, x, y, vx: (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 6, grav: 18, w: 0.22 + Math.random() * 0.25, h: 0.18,
        life: 0.7 + Math.random() * 0.6, add: false, tint, spin: (Math.random() - 0.5) * 16 });
    }
  }
  explode(x: number, y: number) {
    this.flash(x, y, 7, 0xff7a20, 0.45);
    this.flash(x, y, 3.2, 0xfff0c0, 0.2);
    for (let i = 0; i < 9; i++) this.spawn({ tex: this.tex.glow, x, y, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.3) * 6, drag: 3, w: 1.4 + Math.random(), grow: 0.6, life: 0.35 + Math.random() * 0.25, tint: 0xff8a30 });
    this.sparks(x, y, 34, 0xffc050, 13);
    this.chunks(x, y, 10, 0x59626c);
    for (let i = 0; i < 8; i++) this.smoke(x + (Math.random() - 0.5) * 1.5, y + (Math.random() - 0.5), 1.2, 0x39444c, 0.7);
  }
}
