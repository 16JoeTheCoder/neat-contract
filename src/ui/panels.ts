import { validateGenome } from '../shared/brain';
import type { DoctrinePreset, SimControllerAPI, SimSnapshot } from '../shared/contracts';
import { createBrainGraph } from './brainGraph';
import { button, h, money, setHidden, setPressed, setText } from './dom';

const DOCTRINES: DoctrinePreset[] = ['BALANCED', 'AGGRESSIVE', 'SNIPER', 'EVASIVE'];

const selectedTeam = (s: SimSnapshot): 0 | 1 => ((s.mechs.find((m) => m.isSelected)?.team ?? 0) % 2) as 0 | 1;

export function createBrainPanel(api: SimControllerAPI, refresh: () => void) {
  const graph = createBrainGraph();
  const note = h('output', { class: 'note' });
  const say = (text: string) => { note.textContent = text; setTimeout(() => { note.textContent = ''; }, 3000); };
  const chips = DOCTRINES.map((d) =>
    [d, button(d, `doctrine-${d}`, () => { api.setDoctrine(selectedTeam(api.getSnapshot()), d); refresh(); })] as const);

  const exportBtn = button('EXPORT', 'genome-export', () => {
    const g = api.exportSelectedGenome();
    if (!g) return say('NO BRAIN');
    const url = URL.createObjectURL(new Blob([JSON.stringify(g, null, 2)], { type: 'application/json' }));
    h('a', { href: url, download: `${g.archetype}.genome.json` }).click();
    URL.revokeObjectURL(url);
  }, 'text');
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, testid: 'genome-file', change: async () => {
    const f = file.files?.[0];
    if (!f) return;
    let g = null;
    try { g = validateGenome(JSON.parse(await f.text())); } catch { /* not JSON */ }
    file.value = '';
    if (!g) return say('BAD GENOME');
    api.importGenome(selectedTeam(api.getSnapshot()), g);
    say('IMPORTED');
    refresh();
  } });
  const importBtn = button('IMPORT', 'genome-import', () => file.click(), 'text');

  const tools = h('span', { class: 'tools' }, note, importBtn, exportBtn, file);
  const el = h('section', { class: 'panel brain', hidden: true },
    h('div', { class: 'head' }, h('small', {}, 'DOCTRINE'), tools), graph.el,
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Doctrine' }, ...chips.map((c) => c[1])));
  const toggle = button('BRAIN', 'brain-toggle', () => {
    el.hidden = !el.hidden;
    toggle.setAttribute('aria-expanded', String(!el.hidden));
    refresh();
  }, 'corner left brain-toggle');
  toggle.setAttribute('aria-expanded', 'false');

  return {
    el,
    toggle,
    update(s: SimSnapshot) {
      if (el.hidden) return;
      const doctrine = s.settings.doctrine[selectedTeam(s)];
      for (const [d, b] of chips) setPressed(b, d === doctrine);
      // Without a brain only the doctrine chips are worth showing.
      setHidden(graph.el, !s.selectedBrain);
      setHidden(tools, !s.selectedBrain);
      if (s.selectedBrain) graph.draw(s.selectedBrain.genome, s.selectedBrain.nodeActivations);
    },
  };
}

export function createFitnessPanel(api: SimControllerAPI, refresh: () => void) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 32');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'spark');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(NS, 'polyline');
  svg.append(line);
  const peak = h('b', { class: 'num' });
  const stat = (label: string) => {
    const v = h('b', { class: 'num' });
    return { v, el: h('span', { class: 'stat' }, h('small', {}, label), v) };
  };
  const win = stat('WIN A'), perKill = stat('$/KILL'), limbs = stat('LIMBS A:B');
  const stats = h('div', { class: 'row stats' }, win.el, perKill.el, limbs.el);
  const pilot = button('PILOT', 'pilot', () => { api.toggleManualPilot(); refresh(); }, 'accent corner right');
  pilot.prepend(h('kbd', {}, 'TAB'));
  const el = h('section', { class: 'panel fitness' }, h('div', { class: 'head' }, h('small', {}, 'FITNESS'), peak), svg, stats);
  let drawn = '';
  const phone = matchMedia('(max-width: 600px)');

  return {
    el,
    pilot,
    update(s: SimSnapshot) {
      const hist = s.fitnessHistory;
      const key = hist.join();
      if (key !== drawn) {
        drawn = key;
        const lo = Math.min(...hist), span = Math.max(1, Math.max(...hist) - lo);
        line.setAttribute('points', hist.map((v, i) => `${(i * 100) / Math.max(1, hist.length - 1)},${30 - ((v - lo) / span) * 28}`).join(' '));
      }
      setText(peak, Math.round(s.peakFitness).toString());
      const sd = s.showdown;
      setHidden(stats, !sd);
      if (sd) {
        const rounds = sd.teamAWins + sd.teamBWins + sd.draws;
        setText(win.v, rounds ? `${Math.round((100 * sd.teamAWins) / rounds)}%` : '–');
        const k = sd.teamACostPerKill;
        setText(perKill.v, k === null ? '–' : k >= 1000 ? `$${Math.round(k / 1000)}k` : money(k));
        setText(limbs.v, `${sd.teamALimbsLost}:${sd.teamBLimbsLost}`);
      }
      setPressed(pilot, s.mechs.some((m) => m.isManualPilot));
      setHidden(el, hist.length < 2 || phone.matches);
    },
  };
}

export function createShowdownStrip(api: SimControllerAPI, refresh: () => void) {
  const reason = h('output', { class: 'reason', role: 'alert' });
  const budget = h('input', { type: 'number', min: 0, step: 10000, inputmode: 'numeric', testid: 'budget', class: 'num',
    change: () => {
      const r = api.setShowdownBudget(Number(budget.value));
      reason.textContent = r.ok ? '' : r.reason ?? 'Refused';
      refresh();
    },
    keydown: (e) => { if ((e as KeyboardEvent).key === 'Enter') budget.blur(); },
  });
  const a = h('b', { class: 'a' }), b = h('b', { class: 'b' }), round = h('small');
  const spareA = h('b', { class: 'num a' }), spareB = h('b', { class: 'num b' });
  const el = h('section', { class: 'panel showdown' },
    h('label', { class: 'stat' }, h('small', {}, 'BUDGET $'), budget),
    h('span', { class: 'score' }, a, round, b),
    h('span', { class: 'stat unspent' }, h('small', {}, 'UNSPENT'), h('span', {}, spareA, spareB)),
    reason,
  );
  return {
    el,
    update(s: SimSnapshot) {
      const sd = s.showdown;
      setHidden(el, s.mode !== 'SHOWDOWN_2C' || !sd);
      if (el.hidden || !sd) return;
      if (document.activeElement !== budget && !reason.textContent && budget.value !== String(s.settings.showdownBudget))
        budget.value = String(s.settings.showdownBudget);
      setText(a, String(sd.teamAWins));
      setText(b, String(sd.teamBWins));
      setText(round, `ROUND ${sd.round}`);
      setText(spareA, money(sd.teamAUnspent));
      setText(spareB, money(sd.teamBUnspent));
    },
  };
}
