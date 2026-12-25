import { ARENA_HEIGHT_M, ARENA_WIDTH_M } from '../shared/contracts';

const TOP = 72, MARGIN = 2;
const FLOOR = 0.83, FLOOR_PORTRAIT = 0.72; // floor line as a fraction of the height
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Subject { x: number; top: number; height: number }
/** The focus mech and its opponent. */
export interface Framing { focus: Subject; other: Subject | null }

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
  private get portrait() { return this.w < this.h; }
  private get floorLine() { return this.h * (this.portrait ? FLOOR_PORTRAIT : FLOOR); }
  // portrait screens need more than 3x for a readable mech
  private get maxZoom() { return this.portrait ? Math.max(3, 36 / this.base) : 3; }

  setView(zoom: number, x: number, y: number) {
    this.following = false;
    this.zoom = zoom; this.cx = x; this.cy = y;
    this.clampView();
  }

  private clampView() {
    this.zoom = clamp(this.zoom, 1, this.maxZoom);
    const s = this.scale, half = this.w / 2 / s;
    this.cx = half * 2 >= ARENA_WIDTH_M + 2 * MARGIN ? ARENA_WIDTH_M / 2 : clamp(this.cx, half - MARGIN, ARENA_WIDTH_M - half + MARGIN);
    const lowest = this.floorLine; // floor line never higher than this
    const floor = clamp(this.floorY, lowest, Math.max(lowest, (ARENA_HEIGHT_M + MARGIN) * s));
    this.cy = (floor - this.h / 2) / s;
  }

  update(frame: Framing | null, dt: number) {
    if (this.following && frame) {
      const { focus, other } = frame;
      const top = TOP * clamp(this.w / 900, 0.5, 1), room = this.floorLine - top;
      let scale: number, x: number;
      if (this.portrait) {
        const min = 125 / focus.height, max = 36;
        const span = other ? Math.abs(other.x - focus.x) : 0;
        const near = !!other && span + 5 <= this.w / min;
        const maxY = near ? Math.max(focus.top, other!.top) : focus.top;
        scale = clamp(Math.min(near ? this.w / (span + 5) : max, room / (maxY + 1)), Math.min(min, room / (maxY + 1)), max);
        x = near ? (focus.x + other!.x) / 2 : focus.x + (other ? Math.sign(other.x - focus.x) * Math.min(3, this.w / scale / 2 - 3) : 0);
      } else {
        const span = other ? Math.abs(other.x - focus.x) : 0;
        const maxY = Math.max(focus.top, other?.top ?? 0);
        scale = Math.min(this.w / (Math.min(span, 30) * 1.08 + 6), room / (maxY + 0.7));
        const half = this.w / clamp(scale, this.base, this.base * this.maxZoom) / 2;
        x = !other ? focus.x : span > 30 ? focus.x + Math.sign(other.x - focus.x) * Math.max(0, half - 4) : (focus.x + other.x) / 2;
      }
      const zoom = clamp(scale / this.base, 1, this.maxZoom);
      const k = this.fresh ? 1 : 1 - Math.exp(-3.5 * dt);
      this.zoom *= (zoom / this.zoom) ** k;
      this.cx += (x - this.cx) * k;
      this.cy = (this.floorLine - this.h / 2) / this.scale;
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
      this.zoom = clamp(this.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), 1, this.maxZoom);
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
