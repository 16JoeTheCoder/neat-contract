import type { ArenaRenderer } from '../shared/render';
export function createRenderer(): ArenaRenderer {
  return { mount: async () => {}, draw() {}, screenToWorld: (x, y) => ({ x, y }), pick: () => null, setView() {}, preview() {}, destroy() {} };
}
