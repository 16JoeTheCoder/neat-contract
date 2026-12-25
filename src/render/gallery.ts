import { PRESETS } from '../shared/catalog';
import { createRenderer } from './index';
import { makeGallery, type View } from './fixtures';

const params = new URLSearchParams(location.search);
const view = (params.get('view') ?? 'duel') as View;
const manual = params.has('manual');
let virtual = 0;
if (manual) performance.now = () => virtual;

const stage = document.getElementById('stage')!, overlay = document.getElementById('labels')!;
const renderer = createRenderer();
await renderer.mount(stage);
const gallery = makeGallery(view, params.has('solid'));
if (gallery.view) renderer.setView(...gallery.view);
const labels = gallery.labels.map((l) => {
  const el = overlay.appendChild(document.createElement('span'));
  el.textContent = l.text;
  return { el, l };
});
if (view === 'presets') Object.values(PRESETS).forEach((bp) => renderer.preview(document.getElementById('cards')!.appendChild(document.createElement('div')), bp));

const place = () => {
  const o = renderer.screenToWorld(0, 0), u = renderer.screenToWorld(100, 100);
  for (const { el, l } of labels) {
    el.style.left = `${((l.x - o.x) / (u.x - o.x)) * 100}px`;
    el.style.top = `${((o.y - l.y) / (o.y - u.y)) * 100}px`;
  }
};
const frame = (dt: number) => { gallery.step(dt); renderer.draw(gallery.snap()); place(); };

if (manual) {
  Object.assign(window, { __step: (n: number) => { for (let i = 0; i < n; i++) { virtual += 1000 / 60; frame(1 / 60); } } });
} else {
  let last = performance.now();
  const loop = () => {
    const now = performance.now();
    frame(Math.min(0.05, (now - last) / 1000));
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
Object.assign(window, { __renderer: renderer, __ready: true });
