import type { SimControllerAPI } from '../shared/contracts';
import type { ArenaRenderer } from '../shared/render';
import { h } from './dom';
import { createEditor } from './editor';
import { createCards, createTopBar } from './hud';
import { bindInput } from './input';
import { createBrainPanel, createFitnessPanel, createShowdownStrip } from './panels';

export function mountUI(root: HTMLElement, api: SimControllerAPI, renderer: ArenaRenderer): void {
  const refresh = () => {
    const s = api.getSnapshot();
    for (const part of parts) part.update(s);
  };
  const editor = createEditor(api, renderer, () => { hud.hidden = false; });
  const top = createTopBar(api, () => { input.release(); hud.hidden = true; editor.open(); }, refresh);
  const cards = createCards();
  const brain = createBrainPanel(api, refresh);
  const showdown = createShowdownStrip(api, refresh);
  const fitness = createFitnessPanel(api, refresh);
  const parts = [top, cards, brain, showdown, fitness];
  const hud = h('div', { class: 'hud' }, top.el, ...cards.els, h('div', { class: 'bottom' }, brain.el, showdown.el, fitness.el));
  root.append(hud, editor.el);

  // A mouse click must not leave focus on a button, or Space and Tab would act on it.
  root.addEventListener('mousedown', (e) => {
    if (!(e.target as Element).closest('button')) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
  });
  const stage = document.getElementById('stage')!;
  stage.addEventListener('pointerdown', top.closeMenu);
  const input = bindInput(api, renderer, stage, { editorOpen: () => editor.isOpen, closeEditor: editor.close, refresh });

  refresh();
  setInterval(refresh, 100);
}
