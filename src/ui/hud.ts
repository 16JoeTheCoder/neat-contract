import { computeBlueprintStats } from '../shared/catalog';
import type { ArenaMode, MechSnapshot, PopSize, SimControllerAPI, SimSnapshot, SimSpeed } from '../shared/contracts';
import { button, h, money, setAttr, setFill, setHidden, setPressed, setText } from './dom';

const MODES: [ArenaMode, string][] = [
  ['SHOWDOWN_2C', '2C SHOWDOWN'], ['TARGET_DRILL', 'TARGET'], ['DODGE_DRILL', 'DODGE'],
  ['FFA', 'FFA'], ['SQUAD_RVB', 'SQUAD'], ['GHOST_SPAR', 'GHOST'],
];

export function createTopBar(api: SimControllerAPI, openEditor: () => void, refresh: () => void) {
  const act = (f: () => void) => () => { f(); refresh(); };
  const speeds = ([1, 5, 10] as SimSpeed[]).map((v) =>
    [v, button(`${v}x`, `speed-${v}`, act(() => { api.setSpeed(v); api.setPaused(false); }))] as const);
  const pause = button('PAUSE', 'pause', act(() => api.setPaused(!api.getSnapshot().settings.paused)));
  const actual = h('output', { class: 'actual', 'aria-label': 'Actual speed' });
  const modes = MODES.map(([m, label]) => [m, button(label, `mode-${m}`, act(() => { api.setMode(m); closeMenu(); }))] as const);
  const pops = ([16, 32, 50] as PopSize[]).map((n) => [n, button(String(n), `pop-${n}`, act(() => api.setPopSize(n)))] as const);
  const gen = h('b'), stage = h('b');
  const auto = button('AUTO-TRAIN', 'auto-train', act(() => api.triggerAutoTrain(!api.getSnapshot().settings.autoTrain)), 'toggle');

  const menu = h('div', { class: 'menu' },
    h('div', { class: 'group modes', role: 'group', 'aria-label': 'Mode' }, ...modes.map((x) => x[1])),
    h('div', { class: 'group' },
      h('span', { class: 'stat' }, h('small', {}, 'GEN'), gen),
      h('span', { class: 'stat' }, h('small', {}, 'STAGE'), stage),
      h('span', { class: 'group', role: 'group', 'aria-label': 'Population' }, h('small', {}, 'POP'), ...pops.map((x) => x[1]))),
    h('div', { class: 'group' }, auto),
  );
  const menuBtn = button('MENU', 'menu', () => setMenu(!el.classList.contains('open')), 'menu-btn');
  menuBtn.setAttribute('aria-expanded', 'false');
  const setMenu = (open: boolean) => { el.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
  const closeMenu = () => setMenu(false);

  const el = h('header', { class: 'top' },
    h('div', { class: 'group', role: 'group', 'aria-label': 'Speed' }, ...speeds.map((x) => x[1]), pause, actual),
    menu,
    h('div', { class: 'group end' }, menuBtn, button('EDITOR', 'editor-open', () => { closeMenu(); openEditor(); }, 'accent')),
  );

  return {
    el,
    closeMenu,
    update(s: SimSnapshot) {
      const { paused, popSize, autoTrain, ghostReady } = s.settings;
      for (const [v, b] of speeds) setPressed(b, s.speed === v);
      setPressed(pause, paused);
      setText(pause, paused ? 'PLAY' : 'PAUSE');
      const slow = !paused && s.actualSpeed < s.speed * 0.95;
      setHidden(actual, !slow);
      if (slow) setText(actual, `${s.actualSpeed.toFixed(1)}x`);
      // Under AUTO-TRAIN the stage picks the scenario: underline it, and only drills count (stages 3 and 4 are duels).
      const staged = autoTrain && s.curriculumStage <= 2 ? (s.curriculumStage === 1 ? 'TARGET_DRILL' : 'DODGE_DRILL') : null;
      for (const [m, b] of modes) {
        setPressed(b, !autoTrain && s.mode === m);
        setAttr(b, 'aria-current', m === staged);
        if (m === 'GHOST_SPAR' && b.disabled === ghostReady) b.disabled = !ghostReady;
      }
      for (const [n, b] of pops) setPressed(b, popSize === n);
      setPressed(auto, autoTrain);
      setText(gen, String(s.generation).padStart(3, '0'));
      setText(stage, `${s.curriculumStage}/4`);
    },
  };
}

/** The focus mech and its opponent, team A side first. Same choice as the camera: living mechs, nearest enemy. */
let shown = -1;
function focusPair(s: SimSnapshot): (MechSnapshot | undefined)[] {
  const match = s.mechs.filter((m) => m.matchId === s.focusMatchId), live = match.filter((m) => m.isAlive);
  const a = match.find((m) => m.isSelected) ?? live.find((m) => m.id === shown) ?? live.find((m) => m.team === 0) ?? live[0] ?? match[0];
  if (!a) return [];
  shown = a.id;
  const dist = (m: MechSnapshot) => Math.hypot(m.x - a.x, m.y - a.y) + (m.isAlive ? 0 : 1000);
  const b = match.filter((m) => m.team !== a.team).sort((p, q) => dist(p) - dist(q))[0];
  return a.team % 2 === 1 ? [b, a] : [a, b];
}

function card(side: 'left' | 'right') {
  const name = h('h2'), cost = h('span', { class: 'num' }), hp = h('i'), heat = h('i');
  const meter = (label: string, fill: HTMLElement, cls: string) =>
    h('div', { class: `seg ${cls}`, role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
  const hpBar = meter('Hull', hp, 'hp'), heatBar = meter('Heat', heat, 'heat');
  const el = h('section', { class: `panel card ${side}` }, h('div', { class: 'row' }, name, cost), hpBar, heatBar);
  return {
    el,
    update(m: MechSnapshot | undefined, s: SimSnapshot) {
      setHidden(el, !m);
      if (!m) return;
      const team = m.team % 2;
      el.classList.toggle('team-b', team === 1);
      el.classList.toggle('dead', !m.isAlive);
      el.classList.toggle('overheated', m.overheated);
      setText(name, m.name);
      const bp = s.settings.blueprints[team];
      // Drill targets are not the team's blueprint, so its price does not apply.
      setHidden(cost, m.name !== bp.name);
      setText(cost, money(computeBlueprintStats({ ...bp, tuning: m.tuning }).totalCost));
      setFill(hp, Math.ceil(m.hpRatio * 20) / 20);
      setFill(heat, Math.ceil(m.heatRatio * 20) / 20);
      hpBar.setAttribute('aria-valuenow', String(Math.round(m.hpRatio * 100)));
      heatBar.setAttribute('aria-valuenow', String(Math.round(m.heatRatio * 100)));
    },
  };
}

export function createCards() {
  const cards = [card('left'), card('right')];
  return {
    els: cards.map((c) => c.el),
    update(s: SimSnapshot) {
      const pair = focusPair(s);
      cards.forEach((c, i) => c.update(pair[i], s));
    },
  };
}
