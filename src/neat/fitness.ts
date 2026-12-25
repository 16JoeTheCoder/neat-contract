import type { DoctrinePreset } from '../shared/contracts';
import type { MatchResult } from '../shared/match';

export function fitness(r: MatchResult, doctrine: DoctrinePreset): number {
  const damage = doctrine === 'AGGRESSIVE' ? 1.3 : 1;
  const aim = doctrine === 'SNIPER' ? 1.5 : 1;
  const waste = doctrine === 'SNIPER' ? 2 : 1;
  const dodge = doctrine === 'EVASIVE' ? 2 : 1;
  const ownHp = doctrine === 'EVASIVE' ? 1.5 : 1;
  return Math.max(0,
    100 * damage * r.damageDealt + 35 * r.modulesSheared + (r.kill ? 100 : 0)
    - 40 * ownHp * r.damageTaken
    + Math.min(30, 0.02 * r.inRangeTicks + 0.03 * aim * r.aimTicks)
    + dodge * Math.min(30, 3 * r.dodges)
    - 0.2 * waste * r.wastedShots
    - Math.min(20, 0.08 * r.idleTicks));
}
