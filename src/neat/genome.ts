import type { SerializedGenome } from '../shared/contracts';
import { ACTION_IDS, N_IN, N_OUT, SENSOR_IDS } from '../shared/brain';
import type { Rng } from '../shared/rng';

export type Genome = SerializedGenome;
type Conn = Genome['conns'][number];

const FIRST_HIDDEN = N_IN + N_OUT;
const BASE_INNOV = N_IN * N_OUT;
// MOVE_X, THRUST, AIM_OFFSET, FIRE, DASH: lean toward advancing, hopping and shooting.
// Base aim is already good and firing pays, so those two outputs start nearly input-independent.
const OUT_BIAS = [0.4, 0.3, 0, 1.5, -0.3];
const OUT_BIAS_SPREAD = [0.2, 0.2, 0, 0.2, 0.2];
const OUT_WEIGHT = [0.5, 0.5, 0.05, 0.1, 0.5];

/** Global counters; the maps make identical mutations within one generation share ids. */
export class Innovations {
  nextNode = FIRST_HIDDEN;
  nextInnov = BASE_INNOV;
  private conns = new Map<string, number>();
  private splits = new Map<number, number>();
  newGeneration() { this.conns.clear(); this.splits.clear(); }
  conn(inId: number, outId: number) {
    const key = `${inId}:${outId}`;
    let v = this.conns.get(key);
    if (v === undefined) this.conns.set(key, (v = this.nextInnov++));
    return v;
  }
  split(g: Genome, innov: number) {
    let v = this.splits.get(innov);
    if (v === undefined) this.splits.set(innov, (v = this.nextNode++));
    return g.nodes.some((n) => n.id === v) ? this.nextNode++ : v;
  }
}

export const cloneGenome = (g: Genome): Genome => ({ ...g, nodes: g.nodes.map((n) => ({ ...n })), conns: g.conns.map((c) => ({ ...c })) });

export function initialGenome(rng: Rng): Genome {
  const g: Genome = { version: 1, id: '', archetype: '', generation: 0, fitness: 0, nodes: [], conns: [] };
  SENSOR_IDS.forEach((uuid, i) => g.nodes.push({ id: i, type: 'in', uuid, bias: 0 }));
  ACTION_IDS.forEach((uuid, o) => g.nodes.push({ id: N_IN + o, type: 'out', uuid, bias: OUT_BIAS[o] + rng.range(-OUT_BIAS_SPREAD[o], OUT_BIAS_SPREAD[o]) }));
  for (let i = 0; i < N_IN; i++) {
    for (let o = 0; o < N_OUT; o++) g.conns.push({ innov: i * N_OUT + o, inId: i, outId: N_IN + o, weight: rng.range(-OUT_WEIGHT[o], OUT_WEIGHT[o]), enabled: true });
  }
  return g;
}

/** Whether `to` is reachable from `from`, counting disabled genes so re-enabling never closes a cycle. */
function reaches(conns: Conn[], from: number, to: number): boolean {
  const seen = new Set([from]), stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === to) return true;
    for (const c of conns) if (c.inId === id && !seen.has(c.outId)) { seen.add(c.outId); stack.push(c.outId); }
  }
  return false;
}

const clampW = (w: number) => Math.max(-8, Math.min(8, w));

export function mutate(g: Genome, rng: Rng, inn: Innovations): Genome {
  if (rng.next() < 0.8) {
    for (const c of g.conns) {
      const r = rng.next();
      if (r < 0.004) c.weight = rng.range(-1, 1);
      else if (r < 0.31) c.weight = clampW(c.weight + rng.gauss() * 0.12);
    }
    for (const n of g.nodes) if (n.type !== 'in' && rng.next() < 0.3) n.bias = clampW(n.bias + rng.gauss() * 0.12);
  }
  if (rng.next() < 0.05) addConnection(g, rng, inn);
  if (rng.next() < 0.03) addNode(g, rng, inn);
  if (rng.next() < 0.01) {
    const c = g.conns[rng.int(g.conns.length)];
    c.enabled = !c.enabled;
  }
  return g;
}

function addConnection(g: Genome, rng: Rng, inn: Innovations) {
  const from = g.nodes.filter((n) => n.type !== 'out'), to = g.nodes.filter((n) => n.type !== 'in');
  for (let tries = 0; tries < 20; tries++) {
    const a = from[rng.int(from.length)].id, b = to[rng.int(to.length)].id;
    if (a === b || g.conns.some((c) => c.inId === a && c.outId === b) || reaches(g.conns, b, a)) continue;
    g.conns.push({ innov: inn.conn(a, b), inId: a, outId: b, weight: rng.range(-1, 1), enabled: true });
    g.conns.sort((x, y) => x.innov - y.innov);
    return;
  }
}

function addNode(g: Genome, rng: Rng, inn: Innovations) {
  const enabled = g.conns.filter((c) => c.enabled);
  if (!enabled.length) return;
  const c = enabled[rng.int(enabled.length)];
  const id = inn.split(g, c.innov);
  c.enabled = false;
  g.nodes.push({ id, type: 'hidden', bias: 0 });
  g.nodes.sort((x, y) => x.id - y.id);
  g.conns.push(
    { innov: inn.conn(c.inId, id), inId: c.inId, outId: id, weight: 1, enabled: true },
    { innov: inn.conn(id, c.outId), inId: id, outId: c.outId, weight: c.weight, enabled: true },
  );
  g.conns.sort((x, y) => x.innov - y.innov);
}

/** Topology comes from `fit`, so the child stays acyclic. */
export function crossover(fit: Genome, other: Genome, rng: Rng): Genome {
  const child = cloneGenome(fit);
  const genes = new Map(other.conns.map((c) => [c.innov, c]));
  for (const c of child.conns) {
    const o = genes.get(c.innov);
    if (!o) continue;
    if (rng.next() < 0.5) c.weight = o.weight;
    if (!c.enabled || !o.enabled) c.enabled = rng.next() >= 0.75;
  }
  const nodes = new Map(other.nodes.map((n) => [n.id, n]));
  for (const n of child.nodes) {
    const o = nodes.get(n.id);
    if (o && rng.next() < 0.5) n.bias = o.bias;
  }
  return child;
}

export function distance(a: Genome, b: Genome): number {
  let i = 0, j = 0, matching = 0, diff = 0, unmatched = 0;
  // Disjoint and excess genes share one coefficient (c1 = c2 = 1).
  while (i < a.conns.length && j < b.conns.length) {
    const x = a.conns[i], y = b.conns[j];
    if (x.innov === y.innov) { matching++; diff += Math.abs(x.weight - y.weight); i++; j++; }
    else { unmatched++; if (x.innov < y.innov) i++; else j++; }
  }
  unmatched += a.conns.length - i + b.conns.length - j;
  const size = Math.max(a.conns.length, b.conns.length);
  return unmatched / (size < 20 ? 1 : size) + (matching ? (0.4 * diff) / matching : 0);
}

/** Re-ids a validated foreign genome into this trainer's numbering. */
export function adopt(src: Genome, inn: Innovations): Genome {
  const ids = new Map<number, number>();
  const nodes: Genome['nodes'] = SENSOR_IDS.map((uuid, i) => ({ id: i, type: 'in' as const, uuid, bias: 0 }));
  for (const n of src.nodes) {
    if (n.type === 'in') { ids.set(n.id, SENSOR_IDS.indexOf(n.uuid as (typeof SENSOR_IDS)[number])); continue; }
    const id = n.type === 'out' ? N_IN + ACTION_IDS.indexOf(n.uuid as (typeof ACTION_IDS)[number])
      : n.id >= FIRST_HIDDEN ? n.id : inn.nextNode++;
    ids.set(n.id, id);
    nodes.push({ ...n, id });
    inn.nextNode = Math.max(inn.nextNode, id + 1);
  }
  nodes.sort((a, b) => a.id - b.id);
  const conns: Conn[] = [];
  const used = new Set<number>();
  for (const c of [...src.conns].sort((a, b) => Number(b.enabled) - Number(a.enabled))) {
    const a = ids.get(c.inId), b = ids.get(c.outId);
    if (a === undefined || b === undefined || b < N_IN || reaches(conns, b, a) || conns.some((x) => x.inId === a && x.outId === b)) continue;
    let innov = a < N_IN && b < FIRST_HIDDEN ? a * N_OUT + b - N_IN : c.innov;
    if ((innov < BASE_INNOV && !(a < N_IN && b < FIRST_HIDDEN)) || used.has(innov)) innov = inn.nextInnov++;
    used.add(innov);
    inn.nextInnov = Math.max(inn.nextInnov, innov + 1);
    conns.push({ innov, inId: a, outId: b, weight: c.weight, enabled: c.enabled });
  }
  conns.sort((a, b) => a.innov - b.innov);
  return { ...src, nodes, conns };
}
