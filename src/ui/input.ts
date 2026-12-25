import type { ManualInputState, MechSnapshot, SimControllerAPI, SimSnapshot } from '../shared/contracts';
import type { ArenaRenderer } from '../shared/render';
import { h, setHidden } from './dom';

interface Host { editorOpen(): boolean; closeEditor(): void; refresh(): void }

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);

const TOUCH: [string, string][] = [['LEFT', 'KeyA'], ['RIGHT', 'KeyD'], ['DASH', 'ShiftLeft'], ['JUMP', 'KeyW'], ['FIRE', 'Fire']];

export function bindInput(api: SimControllerAPI, renderer: ArenaRenderer, stage: HTMLElement, host: Host) {
  // Keys and mouse mirror what is physically held, piloting or not, so Tab never drops a held key.
  const keys = new Set<string>(), touches = new Set<string>();
  let fire = false, mx = 0, my = 0;
  let aimTouch: number | null = null;
  let last: ManualInputState | null = null;
  const coarse = matchMedia('(pointer: coarse)');
  const pilotMech = () => api.getSnapshot().mechs.find((m) => m.isManualPilot);
  const has = (...codes: string[]) => codes.some((c) => keys.has(c) || touches.has(c));
  const local = (x: number, y: number) => {
    const r = stage.getBoundingClientRect();
    return [x - r.left, y - r.top] as const;
  };

  function opponent(me: MechSnapshot) {
    const range = (m: MechSnapshot) => Math.hypot(m.x - me.x, m.y - me.y);
    const enemies = api.getSnapshot().mechs.filter((m) => m.matchId === me.matchId && m.team !== me.team && m.isAlive);
    return enemies.sort((a, b) => range(a) - range(b))[0] ?? { x: me.x + 10 * me.facing, y: me.y };
  }

  function send() {
    const me = pilotMech();
    if (!me) { last = null; touches.clear(); aimTouch = null; return; }
    // Touch screens aim at the opponent unless a finger is on the arena.
    const aim = coarse.matches && aimTouch === null ? opponent(me) : renderer.screenToWorld(...local(mx, my));
    const next: ManualInputState = {
      moveX: ((has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0)) as -1 | 0 | 1,
      thrust: has('KeyW', 'ArrowUp', 'Space'),
      dash: has('ShiftLeft', 'ShiftRight'),
      fire: fire || has('Fire'), aimWorldX: aim.x, aimWorldY: aim.y,
    };
    const p = last;
    if (p && p.moveX === next.moveX && p.thrust === next.thrust && p.dash === next.dash && p.fire === next.fire &&
      Math.abs(p.aimWorldX - next.aimWorldX) < 0.05 && Math.abs(p.aimWorldY - next.aimWorldY) < 0.05) return;
    last = next;
    api.setManualInput(next);
  }
  const release = () => { keys.clear(); touches.clear(); fire = false; aimTouch = null; send(); };
  function togglePilot() {
    api.toggleManualPilot();
    last = null;
    host.refresh();
  }

  const pads = TOUCH.map(([label, code]) => {
    const up = () => { touches.delete(code); send(); };
    return h('button', { type: 'button', testid: `touch-${label.toLowerCase()}`,
      pointerdown: (e) => { (e.target as Element).setPointerCapture((e as PointerEvent).pointerId); touches.add(code); send(); },
      pointerup: up, pointercancel: up, lostpointercapture: up, contextmenu: (e) => e.preventDefault(),
    }, label);
  });
  const el = h('div', { class: 'touch', role: 'group', 'aria-label': 'Pilot controls', hidden: true }, ...pads);

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (host.editorOpen()) {
      if (e.code === 'Escape') host.closeEditor();
      return;
    }
    const focused = document.activeElement;
    if (focused?.matches('input, select, textarea')) return;
    if (e.code === 'Tab') {
      // Keyboard users keep focus navigation: Shift+Tab enters the HUD, Tab then walks it.
      if (!pilotMech() && (e.shiftKey || focused?.matches(':focus-visible'))) return;
      e.preventDefault();
      if (!e.repeat) togglePilot();
    } else if (e.code === 'Escape') {
      (focused as HTMLElement | null)?.blur();
    } else if (GAME_KEYS.has(e.code)) {
      if (e.code === 'Space' && focused?.matches('button')) return;
      e.preventDefault();
      if (e.code === 'Space' && !pilotMech()) {
        if (!e.repeat) { api.setPaused(!api.getSnapshot().settings.paused); host.refresh(); }
        return;
      }
      keys.add(e.code);
      send();
    }
  });
  window.addEventListener('keyup', (e) => { if (keys.delete(e.code)) send(); });
  window.addEventListener('blur', release);
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && e.pointerId !== aimTouch) return;
    mx = e.clientX;
    my = e.clientY;
  });
  const lift = (e: PointerEvent) => {
    if (e.pointerId === aimTouch) aimTouch = null;
    else if (e.pointerType !== 'touch' && e.button === 0) fire = false;
    else return;
    send();
  };
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur();
    mx = e.clientX;
    my = e.clientY;
    if (pilotMech()) {
      if (e.pointerType === 'touch') aimTouch = e.pointerId;
      else fire = true;
      send();
      return;
    }
    const id = renderer.pick(...local(mx, my));
    if (id !== null) { api.selectMech(id); host.refresh(); }
  });
  // The camera can move under a still mouse, so the aim is re-read every frame.
  const loop = () => { send(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  return {
    el,
    release,
    togglePilot,
    update(s: SimSnapshot) {
      const touching = coarse.matches && s.mechs.some((m) => m.isManualPilot);
      setHidden(el, !touching);
      el.parentElement?.classList.toggle('touch-pilot', touching);
    },
  };
}
