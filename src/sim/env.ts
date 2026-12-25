import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { compileGenome, N_IN, N_OUT, type CompiledBrain } from '../shared/brain';
import { TEAM_SPAWN_X } from '../shared/catalog';
import { MATCH_TICKS, type MechBlueprint } from '../shared/contracts';
import type { MatchConfig, MatchEnv, MatchResult, ScriptId } from '../shared/match';
import { scriptAction } from './scripted';
import { senseMech } from './sense';
import { World } from './world';

const DRILL_BODY: MechBlueprint = {
  id: 'drill', name: 'DUMMY', torsoId: 'torso_mid', legsId: 'legs_heavy', thrusterId: 'thruster_jump', weaponId: 'wpn_auto', sensorId: 'sns_basic',
  tuning: { armorPlating: 1, thrusterOutput: 1, weaponOverclock: 1 }, doctrine: 'BALANCED',
};
const TURRET_BODY: MechBlueprint = { ...DRILL_BODY, name: 'TURRET' };

let ready: Promise<void> | null = null;
export const initPhysics = () => (ready ??= RAPIER.init());

/** A 1v1 match: mech 0 is the learner (team 0), mech 1 the opponent (team 1). */
export class Match implements MatchEnv {
  world!: World;
  over = false;
  private cfg!: MatchConfig;
  private script: ScriptId = 'dummy';
  private brain: CompiledBrain | null = null;
  private foeIn = new Float32Array(N_IN);

  /** Ids: learner = matchId * 100, opponent = matchId * 100 + 1. */
  constructor(readonly matchId = 0) {}

  reset(cfg: MatchConfig) {
    this.world?.free();
    this.cfg = cfg; this.over = false; this.brain = null;
    const drill = cfg.scenario !== 'DUEL', base = this.matchId * 100;
    const [lx, rx] = cfg.sideSwap ? [TEAM_SPAWN_X[1], TEAM_SPAWN_X[0]] : TEAM_SPAWN_X;
    const jitter = ((cfg.seed >>> 0) / 4294967296 - 0.5) * 4;
    this.world = new World([
      { id: base, team: 0, bp: cfg.learner, x: lx + jitter },
      cfg.scenario === 'TARGET_DRILL' ? { id: base + 1, team: 1, bp: DRILL_BODY, x: rx + jitter, omit: ['weapon', 'thruster', 'sensor'] }
        : cfg.scenario === 'DODGE_DRILL' ? { id: base + 1, team: 1, bp: TURRET_BODY, x: rx + jitter, invulnerable: true }
          : { id: base + 1, team: 1, bp: cfg.opponent, x: rx + jitter },
    ], cfg.seed, !drill, this.matchId);
    if (cfg.scenario === 'TARGET_DRILL') this.script = 'dummy';
    else if (cfg.scenario === 'DODGE_DRILL') { this.script = 'turret'; this.world.mechs[1].parts.weapon.spec.range = 70; }
    else if (!cfg.ghost && cfg.opponentGenome) this.brain = compileGenome(cfg.opponentGenome);
    else this.script = cfg.scriptId ?? 'skirmisher';
  }

  sense(out: Float32Array) { senseMech(this.world, this.world.mechs[0], out); }

  step(action: Float32Array): boolean {
    if (this.over) return true;
    const w = this.world, [me, foe] = w.mechs;
    me.action.set(action);
    const ghost = this.cfg.scenario === 'DUEL' ? this.cfg.ghost : undefined;
    if (ghost && ghost.length >= N_OUT) {
      const at = (w.tick % Math.floor(ghost.length / N_OUT)) * N_OUT;
      for (let i = 0; i < N_OUT; i++) foe.action[i] = ghost[at + i];
    } else if (this.brain) {
      senseMech(w, foe, this.foeIn);
      this.brain.forward(this.foeIn, foe.action);
    } else scriptAction(this.script, w, foe, foe.action);
    w.step();
    this.over = !me.alive || !foe.alive || w.tick >= MATCH_TICKS;
    return this.over;
  }

  result(): MatchResult {
    const w = this.world, [me, foe] = w.mechs;
    const hpMe = me.alive ? w.hpRatio(me) : 0, hpFoe = foe.alive ? Math.max(0, 1 - foe.taken / foe.maxHp) : 0;
    const kill = !foe.alive;
    return {
      damageDealt: Math.min(1, me.dealt / foe.maxHp), damageTaken: Math.min(1, me.taken / me.maxHp),
      modulesSheared: me.sheared, kill, survived: me.alive, win: me.alive && (kill || hpMe > hpFoe),
      inRangeTicks: me.inRange, aimTicks: me.aimed, dodges: me.dodges, wastedShots: me.wasted, idleTicks: me.idle, ticks: w.tick,
    };
  }
}

export async function createMatchEnv(): Promise<MatchEnv> {
  await initPhysics();
  return new Match();
}
