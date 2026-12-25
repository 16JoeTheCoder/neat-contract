import { PRESETS, SOCKETS, computeBlueprintStats, moduleAt, modulesFor, socketKey, standHeight, type PresetId } from '../shared/catalog';
import type { MechBlueprint, SimControllerAPI, SocketType, TuningSliders } from '../shared/contracts';
import type { ArenaRenderer } from '../shared/render';
import { button, h, money, setFill, setHidden, setPressed, setText } from './dom';

const TAB: Record<SocketType, string> = { torso: 'TORSO', legs: 'LEGS', thruster: 'THRUST', weapon: 'WPN', sensor: 'SNS' };
const SLIDERS: [keyof TuningSliders, string, string][] = [
  ['armorPlating', 'ARMOR', 'armor'], ['thrusterOutput', 'THRUST', 'thrust'], ['weaponOverclock', 'CLOCK', 'clock'],
];
const sameModules = (a: MechBlueprint, b: MechBlueprint) => SOCKETS.every((s) => a[socketKey(s)] === b[socketKey(s)]);
// Sprites are baked at 96 px/m; past about 1.5x they turn soft. The renderer fits them into 90% of the host.
const hostHeight = (bp: MechBlueprint) =>
  ((standHeight(bp) + moduleAt(bp, 'torso').halfH + 2 * moduleAt(bp, 'sensor').halfH) * 96 * 1.5) / 0.9 / Math.min(window.devicePixelRatio || 1, 2);

/** Transparent rows under the sprite, in CSS px. */
function gapUnderFeet(host: HTMLElement) {
  const c = host.querySelector('canvas');
  const g = c?.getContext('2d');
  if (!c || !g || !c.width) return 0;
  const { data } = g.getImageData(0, 0, c.width, c.height);
  let i = data.length - 1;
  while (i > 0 && data[i] < 128) i -= 4;
  return (c.height - 1 - Math.floor(i / 4 / c.width)) * (host.clientHeight / c.height);
}

const copy = (bp: MechBlueprint): MechBlueprint => ({ ...bp, tuning: { ...bp.tuning } });

export function createEditor(api: SimControllerAPI, renderer: ArenaRenderer, onClose: () => void) {
  let draft = copy(api.getSnapshot().settings.blueprints[0]);
  let tab: SocketType = 'weapon';
  let typed = false;
  const autoNames = ['CUSTOM', ...Object.values(PRESETS).map((p) => p.name)];

  const presets = (Object.keys(PRESETS) as PresetId[]).map((id) =>
    [id, button(id.toUpperCase(), `preset-${id}`, () => { draft = copy(PRESETS[id]); typed = false; render(); })] as const);

  const tabs = SOCKETS.map((s) => [s, button(TAB[s], `tab-${s}`, () => { tab = s; render(); })] as const);
  const lists = SOCKETS.map((s) => {
    const items = modulesFor(s).map((m) => {
      const b = button('', `${TAB[s].toLowerCase()}-${m.id}`, () => pick(s, m.id), 'module');
      b.append(h('span', {}, m.label), h('span', { class: 'num' }, money(m.cost)));
      return [m.id, b] as const;
    });
    return { socket: s, items, el: h('div', { class: 'modules' }, ...items.map((i) => i[1])) };
  });

  function pick(s: SocketType, id: string) {
    draft = { ...draft, [socketKey(s)]: id };
    const preset = Object.values(PRESETS).find((p) => sameModules(p, draft));
    if (preset) draft.genomeId = preset.genomeId;
    else delete draft.genomeId;
    if (!typed) draft.name = preset?.name ?? 'CUSTOM';
    render();
  }

  const sliders = SLIDERS.map(([key, label, id]) => {
    const value = h('span', { class: 'num' });
    const input = h('input', { type: 'range', min: 0.5, max: 1.5, step: 0.05, testid: `slider-${id}`, 'aria-label': label,
      input: () => { draft.tuning[key] = Number(input.value); render(); } });
    return { key, input, value, el: h('label', { class: 'slider' }, h('small', {}, label), value, input) };
  });

  const name = h('input', { type: 'text', maxlength: 12, class: 'name', testid: 'name', 'aria-label': 'Name', autocomplete: 'off', spellcheck: 'false',
    input: () => { draft.name = name.value.toUpperCase(); typed = draft.name.trim() !== ''; } });
  const valid = h('output', { class: 'valid' });
  const bar = (label: string, id: string) => {
    const value = h('span', { class: 'num' }), fill = h('i');
    return { value, fill, el: h('div', { class: 'bar', testid: `stat-${id}` }, h('small', {}, label), value, h('div', {}, fill)) };
  };
  const mass = bar('MASS', 'mass'), power = bar('PWR', 'power'), hp = bar('HP', 'hp'), dps = bar('DPS', 'dps'), cost = bar('COST', 'cost');
  cost.el.classList.add('cost');

  const status = h('output', { class: 'status', role: 'status' });
  const deploys = ([0, 1] as const).map((team) => {
    const t = team ? 'b' : 'a';
    return button(`DEPLOY ${t.toUpperCase()}`, `deploy-${t}`, () => {
      const bp = copy(draft);
      bp.name = bp.name.trim() || 'CUSTOM';
      const r = api.deployBlueprint(team, bp);
      status.textContent = r.ok ? `DEPLOYED ${t.toUpperCase()}` : r.reason ?? 'Refused';
      status.classList.toggle('bad', !r.ok);
    }, `deploy ${t}`);
  });

  const host = h('div', { class: 'host' });
  const floor = h('div', { class: 'floor' });
  const preview = h('div', { class: 'preview', testid: 'preview' }, floor, host);

  /** Sizes the sprite's host and lowers it until the feet stand on the floor line. */
  function place() {
    const base = preview.clientHeight - floor.offsetTop;
    host.style.height = `${Math.floor(Math.min(hostHeight(draft), floor.offsetTop / 0.95 - 4))}px`;
    renderer.preview(host, draft);
    host.style.bottom = `${base - gapUnderFeet(host)}px`;
  }
  window.addEventListener('resize', () => { if (!el.hidden) place(); });
  const close = button('CLOSE', 'editor-close', () => hide());
  const el = h('div', { class: 'editor', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Hangar', tabindex: -1, hidden: true },
    h('div', { class: 'panel editor-head' },
      h('h1', {}, 'HANGAR'),
      h('div', { class: 'presets', role: 'group', 'aria-label': 'Preset' }, ...presets.map((p) => p[1])),
      close),
    h('section', { class: 'panel parts' },
      h('div', { class: 'tabs', role: 'group', 'aria-label': 'Socket' }, ...tabs.map((t) => t[1])),
      ...lists.map((l) => l.el),
      h('div', { class: 'sliders' }, ...sliders.map((s) => s.el))),
    preview,
    h('section', { class: 'panel specs' },
      h('div', { class: 'row' }, name, valid),
      mass.el, power.el, hp.el, dps.el, cost.el,
      h('div', { class: 'deploys' }, status, ...deploys)),
  );

  function render() {
    status.textContent = '';
    for (const [id, b] of presets) setPressed(b, sameModules(PRESETS[id], draft));
    for (const [s, b] of tabs) setPressed(b, s === tab);
    for (const l of lists) {
      setHidden(l.el, l.socket !== tab);
      for (const [id, b] of l.items) setPressed(b, draft[socketKey(l.socket)] === id);
    }
    for (const s of sliders) {
      const v = draft.tuning[s.key];
      if (Number(s.input.value) !== v) s.input.value = String(v);
      setText(s.value, `${v.toFixed(2)}x`);
    }
    if (name.value !== draft.name) name.value = draft.name;

    const st = computeBlueprintStats(draft);
    const set = (b: typeof mass, text: string, ratio: number, bad = false) => {
      setText(b.value, text);
      setFill(b.fill, ratio);
      b.el.classList.toggle('bad', bad);
    };
    // Capacity bars share one scale: full bar = capacity.
    set(mass, `${st.totalMass.toFixed(1)} / ${st.massCapacity} T`, st.totalMass / st.massCapacity, st.totalMass > st.massCapacity + 1e-9);
    set(power, `${+st.powerUsed.toFixed(1)} / ${st.powerCapacity} MW`, st.powerUsed / st.powerCapacity, st.powerUsed > st.powerCapacity + 1e-9);
    set(hp, String(Math.round(st.totalHp)), st.totalHp / 1700);
    set(dps, String(Math.round(st.estimatedDps)), st.estimatedDps / 190);
    set(cost, money(st.totalCost), st.totalCost / 105000);
    setText(valid, st.isValid ? 'VALID' : 'OVER LIMIT');
    valid.classList.toggle('bad', !st.isValid);
    for (const d of deploys) d.disabled = !st.isValid;
    place();
  }

  function hide() {
    if (el.hidden) return;
    el.hidden = true;
    onClose();
  }

  return {
    el,
    get isOpen() { return !el.hidden; },
    open() {
      draft = copy(api.getSnapshot().settings.blueprints[0]);
      typed = !autoNames.includes(draft.name);
      el.hidden = false;
      render();
      el.focus({ preventScroll: true });
    },
    close: hide,
  };
}
