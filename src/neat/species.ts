import type { Rng } from '../shared/rng';
import { cloneGenome, crossover, distance, mutate, type Genome, type Innovations } from './genome';

export interface Speciation { threshold: number; reps: Genome[] }

/** Groups the population, moving the threshold until there are 4 to 6 species. */
function speciate(pop: Genome[], s: Speciation): Genome[][] {
  let groups: Genome[][] = [];
  for (let tries = 0; tries < 30; tries++) {
    const reps = [...s.reps];
    groups = reps.map(() => []);
    for (const g of pop) {
      let k = reps.findIndex((r) => distance(g, r) < s.threshold);
      if (k < 0) { k = reps.length; reps.push(g); groups.push([]); }
      groups[k].push(g);
    }
    groups = groups.filter((m) => m.length);
    if (groups.length >= 4 && groups.length <= 6) break;
    s.threshold *= groups.length < 4 ? 0.85 : 1.2;
    // Stale representatives would pin the count high.
    if (groups.length > 6) s.reps = s.reps.slice(0, 6);
  }
  return groups;
}

export function reproduce(pop: Genome[], s: Speciation, popSize: number, rng: Rng, inn: Innovations): Genome[] {
  const byFitness = (a: Genome, b: Genome) => b.fitness - a.fitness;
  const groups = speciate(pop, s).map((m) => m.sort(byFitness));
  s.reps = groups.map((m) => cloneGenome(m[rng.int(m.length)]));
  inn.newGeneration();

  const elites = new Set<Genome>([[...pop].sort(byFitness)[0]]);
  for (const m of groups) if (m.length >= 5) elites.add(m[0]);
  const next = [...elites].map(cloneGenome);

  // Fitness sharing: offspring follow each species' mean fitness (largest remainder).
  const share = groups.map((m) => m.reduce((a, g) => a + g.fitness, 0) / m.length + 1);
  const total = share.reduce((a, b) => a + b, 0);
  const slots = popSize - next.length;
  const exact = share.map((v) => (v / total) * slots);
  const quota = exact.map(Math.floor);
  const order = exact.map((v, i) => i).sort((a, b) => exact[b] - quota[b] - (exact[a] - quota[a]) || a - b);
  for (let k = 0, left = slots - quota.reduce((a, b) => a + b, 0); k < left; k++) quota[order[k]]++;

  groups.forEach((members, k) => {
    const parents = members.slice(0, Math.ceil(members.length / 2)); // cull the bottom half
    // Sorted best first, so the lower index of two draws is a tournament winner.
    const pick = () => Math.min(rng.int(parents.length), rng.int(parents.length));
    for (let n = 0; n < quota[k]; n++) {
      let child: Genome;
      if (parents.length > 1 && rng.next() < 0.75) {
        const a = pick();
        let b = pick();
        if (a === b) b = (a + 1) % parents.length;
        child = crossover(parents[Math.min(a, b)], parents[Math.max(a, b)], rng);
      } else child = cloneGenome(parents[pick()]);
      next.push(mutate(child, rng, inn));
    }
  });
  return next;
}
