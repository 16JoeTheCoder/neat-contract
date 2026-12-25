import './styles/main.css';
import type { SimControllerAPI } from './shared/contracts';
import { createRenderer } from './render';
import { createSim } from './sim/host';
import { mountUI } from './ui';
import { createMockSim } from './ui/mockSim';

declare global { interface Window { __sim?: SimControllerAPI } }

const stage = document.getElementById('stage')!, ui = document.getElementById('ui')!;
const mock = new URLSearchParams(location.search).get('mock') === '1';
const api = mock ? createMockSim() : await createSim();
const renderer = createRenderer();
await renderer.mount(stage);
mountUI(ui, api, renderer);
if (import.meta.env.DEV) window.__sim = api;

const frame = () => { renderer.draw(api.getSnapshot()); requestAnimationFrame(frame); };
requestAnimationFrame(frame);
