import { ARENA_HEIGHT_M, ARENA_WIDTH_M } from '../shared/contracts';

const TOP = 72, BOTTOM = 200, MARGIN = 2;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Box { minX: number; maxX: number; maxY: number }

/** cx, cy = world metres at the screen centre; zoom 1 = whole arena fits. */
export class Camera {
  cx = ARENA_WIDTH_M / 2; cy = 8; zoom = 1; w = 1; h = 1;
  following = true;
  private fresh = true;
  private cleanup: (() => void)[] = [];

  get base() { return Math.min(this.w / ARENA_WIDTH_M, this.h / ARENA_HEIGHT_M); }
  get scale() { return this.base * this.zoom; }
  get floorY() { return this.h / 2 + this.cy * this.scale; }
  screenX(x: number) { return this.w / 2 + (x - this.cx) * this.scale; }
  screenY(y: number) { return this.h / 2 - (y - this.cy) * this.scale; }
  toWorld(x: number, y: number) { return { x: this.cx + (x - this.w / 2) / this.scale, y: this.cy - (y - this.h / 2) / this.scale }; }
  private insets() { const k = clamp(this.w / 900, 0.5, 1); return { top: TOP * k, bottom: BOTTOM * k }; }

  setView(zoom: number, x: number, y: number) {
    this.following = false;
    this.zoom = zoom; this.cx = x; this.cy = y;
    this.clampView();
  }

  private clampView() {
    this.zoom = clamp(this.zoom, 1, 3);
    const s = this.scale, half = this.w / 2 / s;
    this.cx = half * 2 >= ARENA_WIDTH_M + 2 * MARGIN ? ARENA_WIDTH_M / 2 : clamp(this.cx, half - MARGIN, ARENA_WIDTH_M - half + MARGIN);
    const { bottom } = this.insets();
    const lowest = this.h - bottom; // floor line never higher than this
    const floor = clamp(this.floorY, lowest, Math.max(lowest, (ARENA_HEIGHT_M + MARGIN) * s));
    this.cy = (floor - this.h / 2) / s;
  }

  update(box: Box | null, dt: number) {
    if (this.following && box) {
      const { top, bottom } = this.insets();
      const span = box.maxX - box.minX;
      const needW = span * 1.18 + 7.5, needH = box.maxY + 1.6;
      const zoom = clamp(Math.min(this.w / needW, (this.h - top - bottom) / needH) / this.base, 1, 3);
      const k = this.fresh ? 1 : 1 - Math.exp(-3.5 * dt);
      this.zoom *= (zoom / this.zoom) ** k;
      this.cx += ((box.minX + box.maxX) / 2 - this.cx) * k;
      this.cy = (this.h - bottom - this.h / 2) / this.scale;
      this.fresh = false;
    }
    this.clampView();
  }

  attach(el: HTMLElement) {
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };
    const at = (e: MouseEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    on(el, 'wheel', (e) => {
      e.preventDefault();
      const p = at(e), before = this.toWorld(p.x, p.y);
      this.following = false;
      this.zoom = clamp(this.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), 1, 3);
      const after = this.toWorld(p.x, p.y);
      this.cx += before.x - after.x; this.cy += before.y - after.y;
      this.clampView();
    }, { passive: false });
    let drag: { x: number; y: number; id: number } | null = null;
    on(el, 'pointerdown', (e) => {
      if (e.button !== 1 && e.button !== 2) return;
      e.preventDefault();
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.setPointerCapture(e.pointerId);
    });
    on(el, 'pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      this.following = false;
      this.cx -= (e.clientX - drag.x) / this.scale;
      this.cy += (e.clientY - drag.y) / this.scale;
      drag.x = e.clientX; drag.y = e.clientY;
      this.clampView();
    });
    const end = () => { drag = null; };
    on(el, 'pointerup', end);
    on(el, 'pointercancel', end);
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(window, 'keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (e.code !== 'KeyF' || e.ctrlKey || e.metaKey || e.altKey || t?.closest?.('input,select,textarea,[contenteditable]')) return;
      this.following = true;
    });
  }

  detach() { for (const fn of this.cleanup.splice(0)) fn(); }
}
