// The only randomness source for sim/ and neat/ (mulberry32).
export interface Rng {
  next(): number; // [0, 1)
  range(a: number, b: number): number;
  int(n: number): number; // 0..n-1
  gauss(): number;
  getState(): number;
  setState(s: number): void;
}

export function createRng(seed: number): Rng {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + next() * (b - a),
    int: (n) => Math.floor(next() * n),
    gauss: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    getState: () => s,
    setState: (v) => { s = v >>> 0; },
  };
}

/** Order-sensitive hash, e.g. hashSeed(runSeed, generation, genomeIndex, matchIndex). */
export function hashSeed(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h = Math.imul(h ^ (p | 0), 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
  }
  return h >>> 0;
}
