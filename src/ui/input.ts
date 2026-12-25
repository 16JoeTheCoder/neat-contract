import type { ManualInputState, SimControllerAPI } from '../shared/contracts';
import type { ArenaRenderer } from '../shared/render';

interface Host { editorOpen(): boolean; closeEditor(): void; refresh(): void }

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);

export function bindInput(api: SimControllerAPI, renderer: ArenaRenderer, stage: HTMLElement, host: Host) {
  const keys = new Set<string>();
  let fire = false, mx = 0, my = 0;
  let last: ManualInputState | null = null;
  const piloting = () => api.getSnapshot().mechs.some((m) => m.isManualPilot);
  const has = (...codes: string[]) => codes.some((c) => keys.has(c));
  const local = (x: number, y: number) => {
    const r = stage.getBoundingClientRect();
    return [x - r.left, y - r.top] as const;
  };

  function send() {
    if (!piloting()) { last = null; return; }
    const aim = renderer.screenToWorld(...local(mx, my));
    const next: ManualInputState = {
      moveX: ((has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0)) as -1 | 0 | 1,
      thrust: has('KeyW', 'ArrowUp', 'Space'),
      dash: has('ShiftLeft', 'ShiftRight'),
      fire, aimWorldX: aim.x, aimWorldY: aim.y,
    };
    const p = last;
    if (p && p.moveX === next.moveX && p.thrust === next.thrust && p.dash === next.dash && p.fire === next.fire &&
      Math.abs(p.aimWorldX - next.aimWorldX) < 0.05 && Math.abs(p.aimWorldY - next.aimWorldY) < 0.05) return;
    last = next;
    api.setManualInput(next);
  }
  const release = () => { keys.clear(); fire = false; send(); };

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
      if (!piloting() && (e.shiftKey || focused?.matches(':focus-visible'))) return;
      e.preventDefault();
      if (!e.repeat) { release(); api.toggleManualPilot(); host.refresh(); }
    } else if (e.code === 'Escape') {
      (focused as HTMLElement | null)?.blur();
    } else if (GAME_KEYS.has(e.code)) {
      if (e.code === 'Space' && focused?.matches('button')) return;
      e.preventDefault();
      if (e.code === 'Space' && !piloting()) {
        if (!e.repeat) { api.setPaused(!api.getSnapshot().settings.paused); host.refresh(); }
        return;
      }
      keys.add(e.code);
      send();
    }
  });
  window.addEventListener('keyup', (e) => { if (keys.delete(e.code)) send(); });
  window.addEventListener('blur', release);
  window.addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; });
  window.addEventListener('pointerup', (e) => { if (e.button === 0) { fire = false; send(); } });
  window.addEventListener('pointercancel', release);
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur();
    mx = e.clientX;
    my = e.clientY;
    if (piloting()) { fire = true; send(); return; }
    const id = renderer.pick(...local(mx, my));
    if (id !== null) { api.selectMech(id); host.refresh(); }
  });
  // The camera can move under a still mouse, so the aim is re-read every frame.
  const loop = () => { send(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  return { release };
}
