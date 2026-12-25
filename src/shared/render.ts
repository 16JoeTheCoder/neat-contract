import type { MechBlueprint, SimSnapshot } from './contracts';

export interface ArenaRenderer {
  mount(el: HTMLElement): Promise<void>;
  draw(s: SimSnapshot): void;                              // call every frame; may repeat a snapshot
  screenToWorld(x: number, y: number): { x: number; y: number }; // CSS px relative to the mount element -> metres
  pick(x: number, y: number): number | null;               // CSS px relative to the mount element -> mech id
  setView(zoom: number, panX: number, panY: number): void; // zoom 1 = whole arena fits; pan = camera centre in metres
  preview(el: HTMLElement, bp: MechBlueprint): void;       // idempotent per element; call again to update
  destroy(): void;
}
