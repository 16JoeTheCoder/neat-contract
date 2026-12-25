import type { ActionUUID, SensorUUID, SerializedGenome } from './contracts';

// Runtime order of every sense()/step() vector.
export const SENSOR_IDS: readonly SensorUUID[] = [
  'IN_TARGET_SIN', 'IN_TARGET_COS', 'IN_TARGET_DIST',
  'IN_THREAT0_DX', 'IN_THREAT0_DY', 'IN_THREAT1_DX', 'IN_THREAT1_DY',
  'IN_VEL_X', 'IN_VEL_Y', 'IN_HP_RATIO', 'IN_HEAT_RATIO', 'IN_LEGS_INTACT',
  'IN_RAY_0', 'IN_RAY_1', 'IN_RAY_2', 'IN_RAY_3', 'IN_RAY_4', 'IN_RAY_5', 'IN_RAY_6', 'IN_RAY_7',
];
export const ACTION_IDS: readonly ActionUUID[] = ['OUT_MOVE_X', 'OUT_THRUST', 'OUT_AIM_OFFSET', 'OUT_FIRE', 'OUT_DASH'];
export const N_IN = SENSOR_IDS.length, N_OUT = ACTION_IDS.length;

export interface CompiledBrain {
  /** Genome node id at each index of `activations`. */
  readonly nodeIds: Int32Array;
  /** Raw tanh outputs in ACTION_IDS order. No allocation. `activations` needs nodeIds.length slots. */
  forward(input: Float32Array, output: Float32Array, activations?: Float32Array): void;
}

/** Feed-forward compile. Throws on a cycle or dangling connection. */
export function compileGenome(g: SerializedGenome): CompiledBrain {
  const conns = g.conns.filter((c) => c.enabled);
  const nodeById = new Map(g.nodes.map((n) => [n.id, n]));
  const indeg = new Map(g.nodes.map((n) => [n.id, 0]));
  const outs = new Map<number, number[]>();
  for (const c of conns) {
    if (!nodeById.has(c.inId) || !nodeById.has(c.outId)) throw new Error('Dangling connection');
    if (nodeById.get(c.outId)!.type === 'in') throw new Error('Connection into an input');
    indeg.set(c.outId, indeg.get(c.outId)! + 1);
    let list = outs.get(c.inId);
    if (!list) outs.set(c.inId, (list = []));
    list.push(c.outId);
  }
  const queue = g.nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id).sort((a, b) => a - b);
  for (let i = 0; i < queue.length; i++) {
    for (const o of outs.get(queue[i]) ?? []) {
      const d = indeg.get(o)! - 1;
      indeg.set(o, d);
      if (d === 0) queue.push(o);
    }
  }
  if (queue.length !== g.nodes.length) throw new Error('Genome has a cycle');

  const n = queue.length;
  const index = new Map(queue.map((id, i) => [id, i]));
  const nodeIds = Int32Array.from(queue);
  const inputSlot = new Int32Array(n).fill(-1), bias = new Float32Array(n);
  const outNode = new Int32Array(N_OUT).fill(-1);
  const start = new Int32Array(n + 1);
  const src = new Int32Array(conns.length), w = new Float32Array(conns.length);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const node = nodeById.get(queue[i])!;
    bias[i] = node.bias;
    if (node.type === 'in') inputSlot[i] = SENSOR_IDS.indexOf(node.uuid as SensorUUID);
    if (node.type === 'out') outNode[ACTION_IDS.indexOf(node.uuid as ActionUUID)] = i;
    start[i] = k;
    if (node.type !== 'in') for (const c of conns) if (c.outId === node.id) { src[k] = index.get(c.inId)!; w[k++] = c.weight; }
  }
  start[n] = k;
  const own = new Float32Array(n);

  return {
    nodeIds,
    forward(input, output, activations) {
      const a = activations ?? own;
      for (let i = 0; i < n; i++) {
        const slot = inputSlot[i];
        if (slot >= 0) { a[i] = input[slot]; continue; }
        let s = bias[i];
        for (let j = start[i], e = start[i + 1]; j < e; j++) s += a[src[j]] * w[j];
        a[i] = Math.tanh(s);
      }
      for (let o = 0; o < N_OUT; o++) output[o] = outNode[o] < 0 ? 0 : a[outNode[o]];
    },
  };
}

/** Accepts untrusted JSON: returns the genome, or null if version, UUIDs, numbers or graph are bad. */
export function validateGenome(u: unknown): SerializedGenome | null {
  const g = u as SerializedGenome;
  if (!g || typeof g !== 'object' || g.version !== 1 || !Array.isArray(g.nodes) || !Array.isArray(g.conns)) return null;
  if (typeof g.id !== 'string' || typeof g.archetype !== 'string' || !Number.isFinite(g.generation) || !Number.isFinite(g.fitness)) return null;
  if (g.nodes.length > 2000 || g.conns.length > 20000) return null;
  const ids = new Set<number>(), uuids = new Set<string>();
  for (const n of g.nodes) {
    if (!n || !Number.isInteger(n.id) || ids.has(n.id) || !Number.isFinite(n.bias)) return null;
    ids.add(n.id);
    if (n.type === 'hidden') continue;
    const ok = n.type === 'in' ? SENSOR_IDS.includes(n.uuid as SensorUUID) : n.type === 'out' && ACTION_IDS.includes(n.uuid as ActionUUID);
    if (!ok || uuids.has(n.uuid!)) return null;
    uuids.add(n.uuid!);
  }
  if (!ACTION_IDS.every((a) => uuids.has(a))) return null;
  for (const c of g.conns) if (!c || !Number.isInteger(c.innov) || !Number.isFinite(c.weight) || typeof c.enabled !== 'boolean') return null;
  try { compileGenome(g); } catch { return null; }
  return g;
}
