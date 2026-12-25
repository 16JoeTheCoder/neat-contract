import { ACTION_IDS, SENSOR_IDS, compileGenome } from '../shared/brain';
import type { SerializedGenome } from '../shared/contracts';

const W = 296, H = 100, LABEL_W = 42, A = '255,156,58', B = '70,214,255';
const OUT_LABELS = ['MOVE', 'THRUST', 'AIM', 'FIRE', 'DASH'];

type Pos = { x: number; y: number };

function layout(g: SerializedGenome): Map<number, Pos> {
  const depth = new Map<number, number>();
  for (const id of compileGenome(g).nodeIds) {
    let d = 0;
    for (const c of g.conns) if (c.enabled && c.outId === id) d = Math.max(d, (depth.get(c.inId) ?? 0) + 1);
    depth.set(id, d);
  }
  const hidden = g.nodes.filter((n) => n.type === 'hidden');
  const layers = Math.max(1, ...hidden.map((n) => depth.get(n.id)!)) + 1;
  const columns = new Map<number, number[]>();
  const pos = new Map<number, Pos>();
  const right = W - LABEL_W;
  for (const n of g.nodes) {
    if (n.type === 'in') pos.set(n.id, { x: 4, y: 4 + SENSOR_IDS.indexOf(n.uuid as never) * ((H - 8) / (SENSOR_IDS.length - 1)) });
    else if (n.type === 'out') pos.set(n.id, { x: right, y: 8 + ACTION_IDS.indexOf(n.uuid as never) * ((H - 16) / (ACTION_IDS.length - 1)) });
    else {
      const d = Math.max(1, depth.get(n.id)!);
      columns.set(d, [...(columns.get(d) ?? []), n.id]);
    }
  }
  for (const [d, ids] of columns) ids.forEach((id, i) => pos.set(id, { x: 4 + (right - 4) * (d / layers), y: (H * (i + 1)) / (ids.length + 1) }));
  return pos;
}

export function createBrainGraph() {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Neural network of the selected mech');
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = W * ratio;
  canvas.height = H * ratio;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(ratio, ratio);
  let key = '', pos = new Map<number, Pos>();

  return {
    el: canvas,
    draw(g: SerializedGenome | undefined, act: Record<number, number>) {
      ctx.clearRect(0, 0, W, H);
      if (!g) { key = ''; return; }
      const k = `${g.id}/${g.generation}/${g.nodes.length}/${g.conns.length}`;
      if (k !== key) { key = k; pos = layout(g); }
      for (const c of g.conns) {
        const p = pos.get(c.inId), q = pos.get(c.outId);
        if (!c.enabled || !p || !q) continue;
        const mag = Math.min(1, Math.abs(c.weight) / 2);
        const flow = Math.abs(c.weight * (act[c.inId] ?? 0));
        ctx.strokeStyle = `rgba(${c.weight > 0 ? B : A},${(0.08 + 0.2 * mag + 0.35 * Math.min(1, flow)).toFixed(2)})`;
        ctx.lineWidth = 0.5 + 1.2 * mag;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.font = '500 9px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'middle';
      for (const n of g.nodes) {
        const p = pos.get(n.id)!;
        const v = act[n.id] ?? 0, m = Math.min(1, Math.abs(v));
        ctx.beginPath();
        ctx.arc(p.x, p.y, n.type === 'in' ? 2 : 3.5, 0, 7);
        ctx.fillStyle = '#2C4752';
        ctx.fill();
        ctx.fillStyle = `rgba(${v > 0 ? B : A},${m.toFixed(2)})`;
        ctx.fill();
        if (n.type === 'out') {
          ctx.fillStyle = m > 0.5 ? '#E6EEF2' : '#9AB0BA';
          ctx.fillText(OUT_LABELS[ACTION_IDS.indexOf(n.uuid as never)], p.x + 8, p.y);
        }
      }
    },
  };
}
