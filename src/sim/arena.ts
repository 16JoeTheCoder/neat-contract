import { compileGenome, N_IN, type CompiledBrain } from '../shared/brain';
import { computeBlueprintStats, standHeight } from '../shared/catalog';
import { SHOWDOWN_ROUND_TICKS, type ShowdownTelemetry } from '../shared/contracts';
import { hashSeed } from '../shared/rng';
import type { ArenaSetup } from './protocol';
import { scriptAction } from './scripted';
import { senseMech } from './sense';
import { World, type Mech, type UnitDef } from './world';

export const ARENA_MATCH_ID = 1000;
const PAUSE_TICKS = 120; // aftermath shown before the next round

/** Runs endless rounds of one exhibition setup. */
export class Arena {
  world!: World;
  private round = 0;
  private endAt = 0;
  private wins = [0, 0]; private draws = 0;
  private past = [0, 1].map(() => ({ kills: 0, limbs: 0, damage: 0 }));
  private brains: (CompiledBrain | null)[];
  private nodes: number[];
  private costs: number[];
  private input = new Float32Array(N_IN);

  constructor(readonly setup: ArenaSetup) {
    this.brains = setup.genomes.map((g) => g && compileGenome(g));
    this.nodes = setup.genomes.map((g) => g ? g.nodes.filter((n) => n.type !== 'in').length : 5);
    this.costs = setup.blueprints.map((b) => computeBlueprintStats(b).totalCost);
    this.start();
  }
  free() { this.world.free(); }

  /** Blueprint side of a mech. FFA gives every mech its own team, alternating blueprints. */
  side(m: Mech): 0 | 1 { return (m.team % 2) as 0 | 1; }
  genomeOf(m: Mech) { return this.setup.genomes[this.side(m)]; }
  brainOf(m: Mech) { return this.brains[this.side(m)]; }

  private start() {
    const { kind, counts, blueprints, seed } = this.setup, units: UnitDef[] = [];
    this.round++; this.endAt = 0;
    const seen = [0, 0], total = counts[0] + counts[1];
    for (let i = 0; i < total; i++) {
      const side = seen[0] < counts[0] && (seen[0] <= seen[1] || seen[1] >= counts[1]) ? 0 : 1, k = seen[side]++;
      const bp = blueprints[side], left = kind === 'FFA' ? i % 4 < 2 : (side === 0) === (this.round % 2 === 1);
      const slot = kind === 'FFA' ? i >> 1 : k, col = slot % 8, row = slot >> 3;
      const x = 20 - col * 2.3;
      units.push({ id: ARENA_MATCH_ID * 100 + i, team: kind === 'FFA' ? 2 * k + side : side, bp, x: left ? x : 64 - x, y: row ? 9 + standHeight(bp) : undefined });
    }
    this.world = new World(units, hashSeed(seed, this.round), true, ARENA_MATCH_ID);
  }

  private tally(side: 0 | 1) {
    const t = { kills: 0, limbs: 0, damage: 0, alive: 0 };
    for (const m of this.world.mechs) if (this.side(m) === side) { t.kills += m.kills; t.limbs += m.limbsLost; t.damage += m.dealt; t.alive += +m.alive; }
    return t;
  }

  step() {
    const w = this.world;
    for (const m of w.mechs) {
      if (!m.alive || m.manual) continue;
      const brain = this.brainOf(m);
      if (brain) { senseMech(w, m, this.input); brain.forward(this.input, m.action); }
      else scriptAction(m.index % 3 ? 'skirmisher' : 'rusher', w, m, m.action);
    }
    w.step();
    if (this.endAt) { if (w.tick >= this.endAt) this.next(); return; }
    const teams = new Set(w.mechs.filter((m) => m.alive).map((m) => m.team));
    if (teams.size > 1 && w.tick < SHOWDOWN_ROUND_TICKS) return;
    if (teams.size === 1) this.wins[[...teams][0] % 2]++; else this.draws++;
    this.endAt = w.tick + PAUSE_TICKS;
  }

  private next() {
    for (const s of [0, 1] as const) { const t = this.tally(s), p = this.past[s]; p.kills += t.kills; p.limbs += t.limbs; p.damage += t.damage; }
    this.world.free();
    this.start();
  }

  telemetry(): ShowdownTelemetry {
    const { counts, budget } = this.setup, a = this.tally(0), b = this.tally(1), [pa, pb] = this.past;
    const perKill = (side: 0 | 1, kills: number) => (kills ? (this.costs[side] * counts[side] * this.round) / kills : null);
    return {
      budgetPerSide: budget, round: this.round, teamACount: counts[0], teamBCount: counts[1], teamAAlive: a.alive, teamBAlive: b.alive,
      teamAWins: this.wins[0], teamBWins: this.wins[1], draws: this.draws,
      teamAUnspent: budget - this.costs[0] * counts[0], teamBUnspent: budget - this.costs[1] * counts[1],
      teamACostPerKill: perKill(0, pa.kills + a.kills), teamBCostPerKill: perKill(1, pb.kills + b.kills),
      teamALimbsLost: pa.limbs + a.limbs, teamBLimbsLost: pb.limbs + b.limbs,
      teamANodeEfficiency: (pa.damage + a.damage) / this.nodes[0], teamBNodeEfficiency: (pb.damage + b.damage) / this.nodes[1],
    };
  }
}
