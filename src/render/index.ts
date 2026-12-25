import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { getModule, moduleAt, standHeight } from '../shared/catalog';
import type { MechBlueprint, MechSnapshot, SimEvent, SimSnapshot, DebrisSnapshot, CoverSnapshot, ProjectileSnapshot } from '../shared/contracts';
import type { ArenaRenderer } from '../shared/render';
import { UNIT, loadAtlas, type Atlas } from './atlas';
import { Camera, type Framing, type Subject } from './camera';
import { Fx, fxTextures } from './fx';
import { MechView, TEAM_COLOR, bodyInfo, wx, wy } from './mech';
import { Scene } from './scene';

const GHOST_ALPHA = 0.18;
const MINOR_TINT = 0x9aa8ba; // crowd mechs outside the focus pair

interface Frame {
  t: number;
  mechs: Map<number, MechSnapshot>;
  projectiles: ProjectileSnapshot[];
  covers: Map<number, CoverSnapshot>;
  debris: Map<number, DebrisSnapshot>;
}

interface Hud { root: Container; fill: Sprite; back: Sprite }
interface View { view: MechView; hud: Hud; glow: Sprite; shown: MechSnapshot; smoke: number }

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpAngle = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const byId = <T extends { id: number }>(list: T[]) => new Map(list.map((x) => [x.id, { ...x }]));

class Renderer implements ArenaRenderer {
  private app!: Application;
  private el!: HTMLElement;
  private atlas!: Atlas;
  private scene!: Scene;
  private fx!: Fx;
  private cam = new Camera();
  private world = new Container();
  private ghosts = new Container();
  private backlight = new Container();
  private covers = new Container();
  private debrisLayer = new Container();
  private solidMechs = new Container();
  private pairMechs = new Container();
  private projLayer = new Container();
  private huds = new Container();
  private rays = new Graphics();
  private bracket = new Graphics();
  private views = new Map<number, View>();
  private debrisSprites: Sprite[] = [];
  private projSprites: { body: Sprite; glow: Sprite }[] = [];
  private frames: Frame[] = [];
  private queue: { t: number; e: SimEvent }[] = [];
  private tick = -1;
  private idKey = '';
  private clock = 0;
  private rate = 1;
  private interval = 1 / 60;
  private arrived = 0;
  private last = 0;
  private time = 0;
  private focus = 0;
  private pairIds: [number, number] = [-1, -1];
  private ready = false;
  private dead = false;
  private previews = new Map<HTMLElement, { canvas: HTMLCanvasElement; key: string }>();
  private pendingPreviews = new Map<HTMLElement, MechBlueprint>();

  async mount(el: HTMLElement) {
    this.el = el;
    const options = { antialias: true, resizeTo: el, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2), background: 0x060c10, autoStart: false };
    let app = new Application();
    try {
      await app.init({ ...options, preference: 'webgpu' });
    } catch (err) {
      console.warn('WebGPU failed, using WebGL', err);
      app = new Application();
      await app.init({ ...options, preference: 'webgl' });
    }
    this.atlas = await loadAtlas();
    if (this.dead) { app.destroy(true); return; }
    this.app = app;
    app.canvas.style.display = 'block';
    el.appendChild(app.canvas);
    this.scene = new Scene();
    this.fx = new Fx(fxTextures());
    this.world.addChild(this.scene.ground, this.scene.solids, this.ghosts, this.covers, this.backlight, this.debrisLayer, this.solidMechs, this.pairMechs, this.projLayer, this.fx.layer, this.rays);
    app.stage.addChild(this.scene.back, this.world, this.huds, this.scene.front);
    this.huds.addChild(this.bracket);
    this.cam.attach(el);
    this.resize();
    this.ready = true;
    for (const [p, bp] of this.pendingPreviews) this.preview(p, bp);
    this.pendingPreviews.clear();
  }

  private resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    if (w !== this.app.screen.width || h !== this.app.screen.height) this.app.renderer.resize(w, h);
    this.cam.w = w; this.cam.h = h;
  }

  private reset() {
    this.frames = []; this.queue = [];
    for (const v of this.views.values()) { v.view.destroy(); v.hud.root.destroy({ children: true }); v.glow.destroy(); }
    this.views.clear();
    this.fx.clear();
    this.pairIds = [-1, -1];
  }

  private ingest(s: SimSnapshot, now: number) {
    const idKey = s.mechs.map((m) => m.id).join(',');
    if (s.tick < this.tick || idKey !== this.idKey) this.reset();
    else if (s.tick === this.tick && this.frames.length) return;
    this.idKey = idKey; this.tick = s.tick;
    const prev = this.frames[this.frames.length - 1];
    const frame: Frame = { t: s.simTimeSec, mechs: byId(s.mechs), projectiles: s.projectiles.map((p) => ({ ...p })), covers: byId(s.covers), debris: byId(s.debris) };
    this.frames.push(frame);
    if (this.frames.length > 5) this.frames.shift();
    if (prev) {
      const simDt = frame.t - prev.t, wall = Math.max(0.004, now - this.arrived);
      if (simDt > 0 && wall < 0.5) {
        this.rate = lerp(this.rate, Math.min(20, simDt / wall), 0.08);
        this.interval = Math.max(simDt, lerp(this.interval, simDt, 0.08)); // follows the longer gaps
      }
    } else {
      this.clock = frame.t; this.rate = s.actualSpeed || 1; this.interval = this.rate / 60;
    }
    this.arrived = now;
    for (const e of s.events) this.queue.push({ t: s.simTimeSec, e });
    if (this.queue.length > 200) this.queue.splice(0, this.queue.length - 200);
  }

  /** Render clock trails the newest snapshot by about one and a half intervals. */
  private advance(now: number, real: number) {
    const newest = this.frames[this.frames.length - 1], oldest = this.frames[0];
    const before = this.clock;
    const target = newest.t - this.interval * 1.5 + Math.min(now - this.arrived, 0.1) * this.rate;
    let c = this.clock + real * this.rate;
    c += (target - c) * Math.min(1, real * 4);
    this.clock = Math.max(oldest.t, Math.min(newest.t, Math.max(before, c)));
    if (newest.t - this.clock > Math.max(0.15, this.interval * 5)) this.clock = newest.t - this.interval * 1.5;
    let i = this.frames.length - 1;
    while (i > 0 && this.frames[i - 1].t >= this.clock) i--;
    const b = this.frames[i], a = this.frames[Math.max(0, i - 1)];
    const k = b.t > a.t ? Math.max(0, Math.min(1, (this.clock - a.t) / (b.t - a.t))) : 1;
    return { a, b, k, dt: Math.max(0, this.clock - before) };
  }

  draw(s: SimSnapshot) {
    if (!this.ready) return;
    const now = performance.now() / 1000;
    const real = this.last ? Math.min(0.1, now - this.last) : 1 / 60;
    this.last = now;
    this.time += real;
    this.resize();
    this.ingest(s, now);
    const { a, b, k, dt } = this.advance(now, real);
    this.focus = s.focusMatchId;
    const fast = s.speed > 1;
    this.fx.micro = !fast;
    const skipIk = this.cam.zoom < 1.2;
    const selected = s.mechs.find((m) => m.isSelected);
    this.pickPair(s);
    let solids = 0;
    for (const m of b.mechs.values()) if (m.matchId === this.focus) solids++;
    const crowd = solids > 6;
    const subjects: (Subject | undefined)[] = [];
    for (const [id, to] of b.mechs) {
      let from = a.mechs.get(id) ?? to;
      if (Math.hypot(to.x - from.x, to.y - from.y) > 4) from = to; // teleport: snap
      const m: MechSnapshot = {
        ...to,
        x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), vx: lerp(from.vx, to.vx, k), vy: lerp(from.vy, to.vy, k),
        angle: lerpAngle(from.angle, to.angle, k), aimAngle: lerpAngle(from.aimAngle, to.aimAngle, k),
        thrustIntensity: lerp(from.thrustIntensity, to.thrustIntensity, k),
        shotsFired: k < 0.5 ? from.shotsFired : to.shotsFired,
      };
      const solid = m.matchId === this.focus;
      let v = this.views.get(id);
      if (!v) {
        const glow = this.backlight.addChild(new Sprite(this.fx.tex.glow));
        glow.anchor.set(0.5); glow.blendMode = 'add';
        v = { view: new MechView(this.atlas, this.fx.tex.flame), hud: this.makeHud(), glow, shown: m, smoke: 0 };
        this.views.set(id, v);
        this.scene.reflections.addChild(v.view.reflection);
      }
      v.shown = m;
      const slot = this.pairIds.indexOf(id), inPair = slot >= 0;
      const minor = crowd && solid && !inPair;
      const layer = !solid ? this.ghosts : inPair ? this.pairMechs : this.solidMechs;
      if (v.view.root.parent !== layer) layer.addChild(v.view.root);
      v.view.root.alpha = !solid ? GHOST_ALPHA : minor ? 0.55 : 1;
      v.view.root.tint = minor ? MINOR_TINT : 0xffffff;
      const info = bodyInfo(m);
      const mirror = solid && !minor && m.y - info.bottom < 2.5;
      v.view.update(m, this.clock, dt, real, s.actualSpeed, solid || !skipIk, mirror);
      const view = v.view;
      v.glow.visible = solid && !minor && m.isAlive;
      v.glow.tint = TEAM_COLOR[m.team % 2];
      v.glow.alpha = 0.11;
      v.glow.position.set(wx(m.x), wy(m.y));
      v.glow.setSize((info.top + info.bottom) * 1.7 * UNIT);
      if (view.fired && info.ids.weapon && (solid || !fast)) {
        const spec = getModule(info.ids.weapon);
        if (solid) {
          if (spec.weaponKind === 'blade') this.fx.blade(view.muzzle.x - Math.cos(m.aimAngle) * 0.9, view.muzzle.y - Math.sin(m.aimAngle) * 0.9, m.aimAngle, m.team % 2);
          else this.fx.muzzle(view.muzzle.x, view.muzzle.y, view.muzzle.angle, spec.weaponKind!);
        }
      }
      v.smoke -= dt;
      if (solid && !fast && v.smoke <= 0 && m.isAlive && (m.overheated || m.isCrawlingWreck)) {
        v.smoke = m.overheated ? 0.08 : 0.16;
        this.fx.smoke(view.torsoPos.x - 0.3 * m.facing, view.torsoPos.y + info.torso.halfH * 0.6, 0.6);
      }
      // HP bar
      const hud = v.hud, sc = this.cam.scale;
      hud.root.visible = solid && m.isAlive;
      if (hud.root.visible) {
        const w = Math.max(22, info.torso.halfW * 2 * sc * 0.85) * (minor ? 0.5 : 1), h = minor ? 2 : 4;
        hud.root.position.set(Math.round(this.cam.screenX(m.x) - w / 2), Math.round(this.cam.screenY(view.topY + 0.45) - 6));
        hud.back.setSize(w + 2, h + 2);
        hud.fill.setSize(Math.max(0, w * m.hpRatio), h);
        hud.root.alpha = minor ? 0.65 : 1;
        hud.fill.tint = TEAM_COLOR[m.team % 2];
      }
      if (inPair) subjects[slot] = { x: m.x, top: m.y + info.top + 0.6, height: info.top + info.bottom };
    }

    const framing: Framing | null = subjects[0] ? { focus: subjects[0], other: subjects[1] ?? null } : null;
    this.cam.update(framing, real);
    const sc = this.cam.scale;
    this.world.scale.set(sc / UNIT);
    this.world.position.set(this.cam.screenX(0), this.cam.screenY(wy(0) / UNIT));
    this.scene.update(this.cam, this.time, s.speed === 1);

    const covers: CoverSnapshot[] = [];
    for (const [id, c] of b.covers) {
      const p = a.covers.get(id) ?? c;
      covers.push({ ...c, x: lerp(p.x, c.x, k), y: lerp(p.y, c.y, k), angle: lerpAngle(p.angle, c.angle, k) });
    }
    this.scene.drawCovers(covers, this.focus, this.covers);
    this.drawDebris(a, b, k);
    this.drawProjectiles(b);
    this.emit();
    this.fx.update(dt);
    this.drawSelection(selected);
    this.app.render();
  }

  /** Focus mech (selected, else first living of team A) and its nearest living enemy. */
  private pickPair(s: SimSnapshot) {
    const match = s.mechs.filter((m) => m.matchId === s.focusMatchId);
    const [prevA, prevB] = this.pairIds;
    const a = match.find((m) => m.isSelected)
      ?? match.find((m) => m.id === prevA && m.isAlive)
      ?? match.find((m) => m.team === 0 && m.isAlive) ?? match.find((m) => m.isAlive) ?? match[0];
    if (!a) { this.pairIds = [-1, -1]; return; }
    const foes = match.filter((m) => m.team !== a.team);
    const dist = (m: MechSnapshot) => Math.hypot(m.x - a.x, m.y - a.y) + (m.isAlive ? 0 : 1000);
    let b: MechSnapshot | undefined;
    for (const m of foes) if (!b || dist(m) < dist(b)) b = m;
    // keep the current opponent unless another is clearly closer
    const held = foes.find((m) => m.id === prevB && m.isAlive);
    if (held && b && dist(held) < dist(b) + 4) b = held;
    this.pairIds = [a.id, b?.id ?? -1];
  }

  private emit() {
    let n = 0;
    for (const q of this.queue) {
      if (q.t > this.clock + 1e-6) { this.queue[n++] = q; continue; }
      const e = q.e;
      if (e.matchId !== this.focus) continue;
      if (e.type === 'fire') {
        if (e.kind === 'railgun' && e.x2 !== undefined) this.fx.beam(e.x, e.y, e.x2, e.y2!);
      } else if (e.type === 'hit') this.fx.hit(e.x, e.y, e.kind);
      else if (e.type === 'shear') this.fx.shear(e.x, e.y);
      else if (e.type === 'explode') this.fx.explode(e.x, e.y);
      else { this.fx.chunks(e.x, e.y, 12, 0x55646f); this.fx.smoke(e.x, e.y, 1.4); this.fx.smoke(e.x + 0.4, e.y, 1); }
    }
    this.queue.length = n;
  }

  private drawDebris(a: Frame, b: Frame, k: number) {
    let i = 0;
    for (const [id, d] of b.debris) {
      let spr = this.debrisSprites[i];
      if (!spr) { spr = this.debrisSprites[i] = new Sprite(); this.debrisLayer.addChild(spr); }
      i++;
      const p = a.debris.get(id) ?? d;
      const spec = getModule(d.moduleId);
      const part = spec.socket === 'legs' ? (spec.id === 'legs_skid' ? 'foot' : 'shin') : spec.socket;
      const art = this.atlas.part(d.moduleId, part, d.team % 2, 1);
      const angle = lerpAngle(p.angle, d.angle, k);
      let x = lerp(p.x, d.x, k), y = lerp(p.y, d.y, k);
      // art pivots that are not the module centre
      if (part === 'weapon') { x -= Math.cos(angle) * spec.halfW; y -= Math.sin(angle) * spec.halfW; }
      if (part === 'shin') { x += -Math.sin(angle) * spec.halfH * 0.45; y += Math.cos(angle) * spec.halfH * 0.45; }
      spr.texture = art.tex; spr.anchor.set(art.ax, art.ay); spr.scale.set(art.sx, art.sy);
      spr.position.set(wx(x), wy(y)); spr.rotation = -angle;
      spr.tint = 0x9a9ea6;
      spr.alpha = d.alpha * (d.matchId === this.focus ? 1 : GHOST_ALPHA);
      spr.visible = true;
    }
    for (; i < this.debrisSprites.length; i++) this.debrisSprites[i].visible = false;
  }

  private drawProjectiles(b: Frame) {
    const back = b.t - this.clock;
    const tex = this.fx.tex;
    let i = 0;
    for (const p of b.projectiles) {
      let v = this.projSprites[i];
      if (!v) {
        v = this.projSprites[i] = { body: new Sprite(), glow: new Sprite(tex.glow) };
        v.body.anchor.set(0.85, 0.5); v.glow.anchor.set(0.5); v.glow.blendMode = 'add';
        this.projLayer.addChild(v.glow, v.body);
      }
      i++;
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const x = p.x - p.vx * back, y = p.y - p.vy * back, angle = Math.atan2(p.vy, p.vx);
      const alpha = p.matchId === this.focus ? 1 : GHOST_ALPHA;
      const missile = p.kind === 'missiles', rail = p.kind === 'railgun';
      v.body.texture = missile ? tex.missile : tex.streak;
      v.body.blendMode = missile ? 'normal' : 'add';
      v.body.tint = missile ? 0xffffff : rail ? 0xaef2ff : 0xffdf80;
      v.body.setSize((missile ? 0.7 : rail ? 2.2 : 1.15) * UNIT, (missile ? 0.25 : rail ? 0.22 : 0.16) * UNIT);
      v.body.position.set(wx(x), wy(y)); v.body.rotation = -angle;
      const tail = missile ? 0.45 : 0.25;
      v.glow.position.set(wx(x - (p.vx / speed) * tail), wy(y - (p.vy / speed) * tail));
      v.glow.tint = rail ? 0x46d6ff : missile ? 0xff8a30 : 0xffa030;
      v.glow.setSize((missile ? 1.1 : 0.75) * UNIT, (missile ? 0.9 : 0.55) * UNIT);
      v.body.alpha = alpha; v.glow.alpha = alpha * 0.8;
      v.body.visible = v.glow.visible = true;
      if (missile && p.matchId === this.focus && this.fx.micro && Math.random() < 0.55) {
        this.fx.spawn({ tex: tex.smoke, x: x - (p.vx / speed) * 0.6, y: y - (p.vy / speed) * 0.6, vx: 0, vy: 0.25, w: 0.3, grow: 1.8, life: 0.55, add: false, tint: 0x8797a4, alpha: 0.5 });
      }
    }
    for (; i < this.projSprites.length; i++) this.projSprites[i].body.visible = this.projSprites[i].glow.visible = false;
  }

  private makeHud(): Hud {
    const root = new Container(), back = new Sprite(Texture.WHITE), fill = new Sprite(Texture.WHITE);
    back.tint = 0x060c10; back.alpha = 0.85; fill.position.set(1, 1);
    root.addChild(back, fill);
    this.huds.addChild(root);
    return { root, fill, back };
  }

  private drawSelection(sel: MechSnapshot | undefined) {
    const v = sel && this.views.get(sel.id);
    this.rays.clear();
    this.bracket.visible = !!v;
    if (!v) return;
    const m = v.shown, info = bodyInfo(m), sc = this.cam.scale;
    const x0 = this.cam.screenX(m.x - info.halfW - 0.6), x1 = this.cam.screenX(m.x + info.halfW + 0.6);
    const y0 = this.cam.screenY(v.view.topY + 0.8), y1 = this.cam.screenY(m.y - info.bottom - 0.1);
    const c = Math.max(6, sc * 0.35);
    this.bracket.clear();
    for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      this.bracket.moveTo(x + dx * c, y).lineTo(x, y).lineTo(x, y + dy * c);
    }
    this.bracket.stroke({ width: 1.5, color: 0xe6eef2, alpha: 0.85 });
    const line = UNIT / sc;
    for (const r of sel.rayHits ?? []) {
      const color = r.hitType === 'enemy' ? 0xff5a3c : r.hitType === 'proj' ? 0xffd070 : 0x7fb8cc;
      this.rays.moveTo(wx(r.x1), wy(r.y1)).lineTo(wx(r.x2), wy(r.y2)).stroke({ width: line, color, alpha: r.hitType === 'none' ? 0.18 : 0.5 });
      if (r.hitType !== 'none') this.rays.circle(wx(r.x2), wy(r.y2), 3 * line).fill({ color, alpha: 0.9 });
    }
  }

  screenToWorld(x: number, y: number) { return this.cam.toWorld(x, y); }

  pick(x: number, y: number): number | null {
    const p = this.cam.toWorld(x, y);
    let best: number | null = null, score = Infinity;
    for (const [id, v] of this.views) {
      const m = v.shown, info = bodyInfo(m);
      if (Math.abs(p.x - m.x) > info.halfW + 0.3 || p.y > m.y + info.top + 0.3 || p.y < m.y - info.bottom - 0.3) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y) + (m.matchId === this.focus ? 0 : 1000);
      if (d < score) { score = d; best = id; }
    }
    return best;
  }

  setView(zoom: number, panX: number, panY: number) { this.cam.setView(zoom, panX, panY); }

  preview(el: HTMLElement, bp: MechBlueprint) {
    if (!this.ready) { this.pendingPreviews.set(el, bp); return; }
    const w = el.clientWidth || 240, h = el.clientHeight || 280, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const key = `${JSON.stringify(bp)}|${w}x${h}@${dpr}`;
    let entry = this.previews.get(el);
    if (!entry || entry.canvas.parentElement !== el) {
      const canvas = entry?.canvas ?? document.createElement('canvas');
      canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none';
      el.appendChild(canvas);
      entry = { canvas, key: '' };
      this.previews.set(el, entry);
    }
    if (entry.key === key) return;
    entry.key = key;
    const snap = standing(bp);
    const view = new MechView(this.atlas, this.fx.tex.flame);
    view.update(snap, 0, 0, 0, 1, true, false);
    const shot = this.app.renderer.extract.canvas({ target: view.root, resolution: 1, antialias: true }) as HTMLCanvasElement;
    const c = entry.canvas, g = c.getContext('2d')!;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const k = Math.min((c.width * 0.9) / shot.width, (c.height * 0.9) / shot.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(shot, (c.width - shot.width * k) / 2, (c.height - shot.height * k) / 2, shot.width * k, shot.height * k);
    view.destroy();
  }

  destroy() {
    this.dead = true;
    if (!this.ready) return;
    this.ready = false;
    this.cam.detach();
    this.reset();
    for (const p of this.previews.values()) p.canvas.remove();
    this.previews.clear();
    this.app.destroy(true, { children: true });
  }
}

function standing(bp: MechBlueprint): MechSnapshot {
  return {
    id: 0, matchId: 0, team: 0, name: bp.name, blueprintId: bp.id, tuning: bp.tuning,
    x: 0, y: standHeight(bp), vx: 0, vy: 0, grounded: true, angle: 0, facing: 1, aimAngle: 0,
    hpRatio: 1, heatRatio: 0, overheated: false, isAlive: true, isCrawlingWreck: false, isManualPilot: false, isSelected: false,
    thrustIntensity: 0, muzzleFlash: 0, shotsFired: 0, fitness: 0, generation: 0,
    modules: (['torso', 'legs', 'thruster', 'weapon', 'sensor'] as const).map((socket) => ({ socket, moduleId: moduleAt(bp, socket).id, x: 0, y: 0, angle: 0, hpRatio: 1, attached: true })),
  };
}

export function createRenderer(): ArenaRenderer {
  return new Renderer();
}
