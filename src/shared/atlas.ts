import { getModule } from './catalog';

// public/atlas/atlas.json. All points are metres, +x right, +y up, relative to the pivot, for that entry's facing.
export type AtlasPart = 'torso' | 'thigh' | 'shin' | 'foot' | 'weapon' | 'thruster' | 'sensor';
export interface Pt { x: number; y: number }

/**
 * Pivots: torso, thruster, sensor = module centre. weapon = inner end (rotates to aim; drawn level).
 * thigh = hip, shin = knee, foot = ankle; limbs are drawn hanging straight down.
 * legs_skid has one entry, part 'foot', pivot = module centre.
 */
export interface AtlasEntry {
  moduleId: string; part: AtlasPart; team: 0 | 1; facing: 1 | -1;
  page: number;
  frame: { x: number; y: number; w: number; h: number }; // px in the page
  pivot: Pt;                                             // px from the frame's top-left
  size: { w: number; h: number };                        // m, frame size
  joint?: Pt;      // legs: proximal end, always (0, 0)
  end?: Pt;        // legs: distal joint
  muzzle?: Pt[];   // weapon
  nozzle?: Pt[];   // thruster
}
export interface LegRig {
  kind: 'step' | 'skid';
  thigh: number; shin: number; footH: number; // m
  /** Hip x from the legs-module centre at facing +1, far legs first. Hip y = module top (+halfH). */
  hips: number[];
  /** Gait phase of each leg, 0..1. */
  phase: number[];
}
export interface AtlasManifest {
  version: 1; ppm: number; pages: string[]; // file names next to atlas.json
  entries: AtlasEntry[];
  legs: Record<string, LegRig>;             // copy of LEG_RIGS
}

const rig = (id: string, footH: number, hips: number[], phase: number[]): LegRig => {
  const seg = 0.55 * (2 * getModule(id).halfH - footH);
  return { kind: 'step', thigh: seg, shin: seg, footH, hips, phase };
};
export const LEG_RIGS: Readonly<Record<string, LegRig>> = {
  legs_biped: rig('legs_biped', 0.26, [0.1, -0.1], [0, 0.5]),
  legs_heavy: rig('legs_heavy', 0.28, [-0.62, 0.92, -0.92, 0.62], [0, 0.5, 0.5, 0]),
  legs_skid: { kind: 'skid', thigh: 0, shin: 0, footH: 0, hips: [], phase: [] },
};
