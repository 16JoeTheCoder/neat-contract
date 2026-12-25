// Cheap point-mass stand-in for the sim: rewards closing in, aiming, firing and moving under fire.
import { FIXED_DT, MATCH_TICKS } from '../shared/contracts';
import { getModule, TEAM_SPAWN_X, tuneModule } from '../shared/catalog';
import type { MatchConfig, MatchEnv, MatchResult } from '../shared/match';
import { createRng } from '../shared/rng';

const HP = 500;

export function createFakeEnv(): MatchEnv {
  let cfg: MatchConfig;
  let x = 0, v = 0, ex = 0, hp = HP, enemyHp = HP, heat = 0, cooldown = 0, enemyCooldown = 0, drop = 0;
  let damage = 14, fireRate = 6.5, range = 30, heatPerShot = 4;
  // One incoming shot at a time: ticks left (0 = none) and the x it was aimed at.
  let flight = 0, flightTo = 0;
  let r: MatchResult;
  const facing = () => (ex >= x ? 1 : -1);

  return {
    reset(c) {
      cfg = c;
      const rng = createRng(c.seed);
      x = TEAM_SPAWN_X[c.sideSwap ? 1 : 0] + rng.range(-2, 2);
      ex = TEAM_SPAWN_X[c.sideSwap ? 0 : 1] + rng.range(-2, 2);
      v = heat = cooldown = flight = 0;
      enemyCooldown = rng.int(40);
      drop = rng.range(0.1, 0.2);
      hp = enemyHp = HP;
      const w = tuneModule(getModule(c.learner.weaponId), c.learner.tuning);
      damage = w.damage!; fireRate = w.fireRate!; range = w.range!; heatPerShot = w.heatPerShot!;
      r = { damageDealt: 0, damageTaken: 0, modulesSheared: 0, kill: false, survived: true, win: false,
        inRangeTicks: 0, aimTicks: 0, dodges: 0, wastedShots: 0, idleTicks: 0, ticks: 0 };
    },
    sense(out) {
      const d = Math.abs(ex - x);
      out.fill(0);
      out[1] = 1;
      out[2] = Math.min(1, d / 64);
      if (flight > 0) out[3] = Math.min(1, flight / 60);
      out[7] = (v * facing()) / 20;
      out[9] = hp / HP;
      out[10] = heat / 100;
      out[11] = 1;
      out[12] = Math.max(0, 1 - d / 36);
    },
    step(a) {
      r.ticks++;
      const d = Math.abs(ex - x), f = facing();
      const target = a[0] * 9.5 * f;
      v += (target - v) * 0.2;
      x = Math.max(1, Math.min(63, x + v * FIXED_DT));
      const aimError = Math.abs(a[2] * 0.45 - (drop * d) / 40);
      if (aimError < 0.26) r.aimTicks++;
      if (d <= range && d >= (cfg.learner.doctrine === 'AGGRESSIVE' ? 0.3 : 0.6) * range) r.inRangeTicks++;
      if (r.ticks > 120 && Math.abs(v) < 0.25) r.idleTicks++;

      heat = Math.max(0, heat - 20 * FIXED_DT);
      cooldown -= FIXED_DT;
      if (a[3] > 0.5 && cooldown <= 0 && heat + heatPerShot <= 100) {
        cooldown = 1 / fireRate;
        heat += heatPerShot;
        if (d <= range && aimError < Math.max(0.06, Math.atan(1.5 / Math.max(d, 1)))) enemyHp -= damage;
        else r.wastedShots++;
      }

      if (cfg.scenario !== 'TARGET_DRILL') {
        if (cfg.scenario === 'DUEL') ex += Math.sign(x - ex) * (d > 18 ? 4 : -2) * FIXED_DT;
        if (--enemyCooldown <= 0 && flight === 0) { enemyCooldown = 40; flight = Math.max(1, Math.round((d / 48) * 60)); flightTo = x; }
        if (flight > 0 && --flight === 0) {
          const miss = Math.abs(x - flightTo);
          if (miss < 1) hp -= 20;
          else if (miss < 1.8) r.dodges++;
        }
      }

      if (cfg.scenario === 'DODGE_DRILL') r.damageDealt = Math.min(1, (HP - enemyHp) / HP);
      const kill = cfg.scenario !== 'DODGE_DRILL' && enemyHp <= 0;
      return kill || hp <= 0 || r.ticks >= MATCH_TICKS;
    },
    result() {
      const dodge = cfg.scenario === 'DODGE_DRILL';
      const dealt = Math.min(1, (HP - enemyHp) / HP), taken = Math.min(1, (HP - hp) / HP);
      const kill = !dodge && enemyHp <= 0, survived = hp > 0;
      return { ...r, damageDealt: dealt, damageTaken: taken, kill, survived, win: survived && (kill || dealt > taken) };
    },
  };
}
