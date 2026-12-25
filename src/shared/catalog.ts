import type { DerivedBlueprintStats, MechBlueprint, ModuleSpec, SocketType, TuningSliders } from './contracts';

type Row = Omit<ModuleSpec, 'id' | 'label' | 'socket' | 'cost' | 'mass' | 'powerDraw' | 'hp' | 'shearThreshold' | 'halfW' | 'halfH' | 'shapeVariant'>;
const m = (
  id: string, label: string, socket: SocketType, shapeVariant: ModuleSpec['shapeVariant'],
  cost: number, mass: number, powerDraw: number, hp: number, shearThreshold: number, halfW: number, halfH: number, extra: Row,
): ModuleSpec => ({ id, label, socket, shapeVariant, cost, mass, powerDraw, hp, shearThreshold, halfW, halfH, ...extra });

export const MODULES: readonly ModuleSpec[] = [
  m('torso_light', 'SCOUT CORE', 'torso', 'light', 12000, 4, 0, 160, Infinity, 0.7, 0.8, { powerOutput: 34, maxMassCapacity: 16 }),
  m('torso_mid', 'STRIKER CORE', 'torso', 'medium', 20000, 7.5, 0, 280, Infinity, 0.9, 1.0, { powerOutput: 36, maxMassCapacity: 24 }),
  m('torso_heavy', 'TITAN CORE', 'torso', 'heavy', 35000, 14, 0, 520, Infinity, 1.2, 1.25, { powerOutput: 52, maxMassCapacity: 42 }),
  m('legs_biped', 'BIPED STRIDER', 'legs', 'medium', 8000, 3, 4, 110, 85, 0.6, 0.9, { walkSpeed: 9.5, jumpImpulse: 190 }),
  m('legs_heavy', 'QUAD STOMPER', 'legs', 'quad', 16000, 8, 7, 260, 180, 1.3, 0.8, { walkSpeed: 5.2, jumpImpulse: 260 }),
  m('legs_skid', 'AERO SKIDS', 'legs', 'light', 9000, 2, 3, 90, 75, 0.9, 0.4, { walkSpeed: 7, jumpImpulse: 165 }),
  m('thruster_jump', 'HOP PACK', 'thruster', 'light', 5000, 1.5, 5, 80, 70, 0.35, 0.6, { thrustForce: 170, thrustHeatPerSec: 15 }),
  m('thruster_heavy', 'BOOST RIG', 'thruster', 'heavy', 10000, 3.5, 9, 140, 120, 0.5, 0.8, { thrustForce: 420, thrustHeatPerSec: 18 }),
  m('thruster_wing', 'VECTOR WINGS', 'thruster', 'wing', 18000, 2.5, 14, 100, 80, 0.9, 0.35, { thrustForce: 335, sustainedFlight: true, thrustHeatPerSec: 30 }),
  m('wpn_auto', 'AUTOCANNON', 'weapon', 'auto', 7000, 2.5, 6, 100, 90, 0.8, 0.25, { weaponKind: 'autocannon', damage: 14, fireRate: 6.5, projSpeed: 48, recoilImpulse: 3.5, heatPerShot: 4, range: 30, shearMultiplier: 1 }),
  m('wpn_rail', 'RAILGUN', 'weapon', 'rail', 18000, 5, 14, 120, 110, 1.3, 0.3, { weaponKind: 'railgun', damage: 75, fireRate: 0.7, projSpeed: 110, recoilImpulse: 26, shearMultiplier: 1.1, heatPerShot: 28, range: 60 }),
  m('wpn_missile', 'MICRO-POD', 'weapon', 'missile', 14000, 4, 9, 95, 85, 0.6, 0.5, { weaponKind: 'missiles', damage: 32, fireRate: 1.4, projSpeed: 26, splashRadius: 3.2, recoilImpulse: 8, heatPerShot: 16, range: 35, shearMultiplier: 1 }),
  m('wpn_blade', 'PLASMA RAM', 'weapon', 'blade', 9000, 2, 8, 150, 150, 0.9, 0.3, { weaponKind: 'blade', damage: 55, fireRate: 2.2, lungeImpulse: 100, recoilImpulse: 0, heatPerShot: 10, range: 2.5, shearMultiplier: 1 }),
  m('sns_basic', 'OPTIC POD', 'sensor', 'light', 3000, 0.5, 2, 60, 60, 0.3, 0.25, { sensorRays: 4, sensorRange: 22 }),
  m('sns_tac', 'LIDAR ARRAY', 'sensor', 'medium', 8000, 1.2, 5, 80, 70, 0.4, 0.3, { sensorRays: 6, sensorRange: 36 }),
  m('sns_wide', 'AEGIS RADAR', 'sensor', 'heavy', 15000, 2, 9, 100, 80, 0.55, 0.35, { sensorRays: 8, sensorRange: 52 }),
];

const byId = new Map(MODULES.map((x) => [x.id, x]));
export function getModule(id: string): ModuleSpec {
  const s = byId.get(id);
  if (!s) throw new Error(`Unknown module: ${id}`);
  return s;
}
export const hasModule = (id: string, socket?: SocketType) => byId.has(id) && (!socket || byId.get(id)!.socket === socket);
export const modulesFor = (socket: SocketType) => MODULES.filter((x) => x.socket === socket);

export const SOCKETS: readonly SocketType[] = ['torso', 'legs', 'thruster', 'weapon', 'sensor'];
const SOCKET_KEY = { torso: 'torsoId', legs: 'legsId', thruster: 'thrusterId', weapon: 'weaponId', sensor: 'sensorId' } as const;
export const socketKey = (s: SocketType) => SOCKET_KEY[s];
export const moduleAt = (bp: MechBlueprint, s: SocketType) => getModule(bp[SOCKET_KEY[s]]);

/** Slider-adjusted copy of a module. The sim, editor and stats all use this. */
export function tuneModule(spec: ModuleSpec, t: TuningSliders): ModuleSpec {
  const o: ModuleSpec = { ...spec };
  o.hp *= t.armorPlating;
  o.shearThreshold *= t.armorPlating;
  o.mass *= 0.7 + 0.3 * t.armorPlating;
  if (spec.socket === 'thruster') {
    const k = 0.75 + 0.25 * t.thrusterOutput;
    o.thrustForce! *= t.thrusterOutput;
    o.powerDraw *= k;
    o.thrustHeatPerSec! *= k;
  }
  if (spec.socket === 'weapon') {
    const k = 0.7 + 0.3 * t.weaponOverclock;
    o.fireRate! *= t.weaponOverclock;
    o.projSpeed = (o.projSpeed ?? 0) * t.weaponOverclock;
    o.recoilImpulse! *= k;
    o.heatPerShot! *= k;
  }
  return o;
}

export function computeBlueprintStats(bp: MechBlueprint): DerivedBlueprintStats {
  const mods = SOCKETS.map((s) => tuneModule(moduleAt(bp, s), bp.tuning));
  const sum = (f: (x: ModuleSpec) => number) => mods.reduce((a, x) => a + f(x), 0);
  const torso = mods[0], wpn = mods[3];
  const totalMass = sum((x) => x.mass), powerUsed = sum((x) => x.powerDraw);
  const massCapacity = torso.maxMassCapacity!, powerCapacity = torso.powerOutput!;
  return {
    totalCost: sum((x) => x.cost), totalMass, massCapacity, powerUsed, powerCapacity,
    isValid: totalMass <= massCapacity + 1e-9 && powerUsed <= powerCapacity + 1e-9,
    estimatedDps: wpn.damage! * wpn.fireRate!, totalHp: sum((x) => x.hp),
  };
}

export type PresetId = 'soldier' | 'heavy' | 'flying';
export const PRESETS: Readonly<Record<PresetId, MechBlueprint>> = {
  soldier: { id: 'soldier', name: 'SOLDIER-M1', torsoId: 'torso_mid', legsId: 'legs_biped', thrusterId: 'thruster_jump', weaponId: 'wpn_auto', sensorId: 'sns_tac',
    tuning: { armorPlating: 1, thrusterOutput: 1, weaponOverclock: 1 }, doctrine: 'BALANCED', genomeId: 'soldier' },
  heavy: { id: 'heavy', name: 'HEAVY-H1', torsoId: 'torso_heavy', legsId: 'legs_heavy', thrusterId: 'thruster_heavy', weaponId: 'wpn_rail', sensorId: 'sns_wide',
    tuning: { armorPlating: 1.2, thrusterOutput: 1, weaponOverclock: 1 }, doctrine: 'SNIPER', genomeId: 'heavy' },
  flying: { id: 'flying', name: 'VIPER-F1', torsoId: 'torso_light', legsId: 'legs_skid', thrusterId: 'thruster_wing', weaponId: 'wpn_missile', sensorId: 'sns_tac',
    tuning: { armorPlating: 1, thrusterOutput: 1.2, weaponOverclock: 1 }, doctrine: 'EVASIVE', genomeId: 'flying' },
};

/** Key for champions and genome files: the preset genome, or one key per weapon/legs mix. */
export const archetypeOf = (bp: MechBlueprint) => bp.genomeId ?? `${bp.legsId}+${bp.weaponId}`;

/** Module centre relative to torso centre (m, +y up). The weapon pivots at its inner end: weaponPivot(). */
export function socketAnchor(bp: MechBlueprint, socket: SocketType, facing: 1 | -1 = 1): { x: number; y: number } {
  const t = moduleAt(bp, 'torso'), s = moduleAt(bp, socket);
  switch (socket) {
    case 'torso': return { x: 0, y: 0 };
    case 'legs': return { x: 0, y: -(t.halfH + s.halfH) };
    case 'thruster': return { x: -(t.halfW + s.halfW) * facing, y: 0.2 };
    case 'weapon': return { x: (t.halfW + s.halfW) * facing, y: 0.1 };
    case 'sensor': return { x: 0, y: t.halfH + s.halfH };
  }
}
export const weaponPivot = (bp: MechBlueprint, facing: 1 | -1 = 1) => ({ x: moduleAt(bp, 'torso').halfW * facing, y: 0.1 });
/** Torso-centre height above the sole when standing. */
export const standHeight = (bp: MechBlueprint) => moduleAt(bp, 'torso').halfH + 2 * moduleAt(bp, 'legs').halfH;

// Static arena. Boxes are centre + half extents, metres.
export interface BoxDef { x: number; y: number; hw: number; hh: number }
export const CATWALK_TOP_Y = 6.5;
export const CATWALKS: readonly BoxDef[] = [
  { x: 21, y: 6.2, hw: 5.5, hh: 0.3 },
  { x: 43, y: 6.2, hw: 5.5, hh: 0.3 },
];
export const BOUNDS: readonly BoxDef[] = [
  { x: 32, y: -1, hw: 34, hh: 1 },     // floor, top at y = 0
  { x: 32, y: 29, hw: 34, hh: 1 },     // ceiling, bottom at y = 28
  { x: -1, y: 14, hw: 1, hh: 16 },     // left wall
  { x: 65, y: 14, hw: 1, hh: 16 },     // right wall
];
export const COVER_HP = 180, COVER_MASS = 5;
/** 6 pushable covers; absent in TARGET_DRILL and DODGE_DRILL. */
export const COVER_SPAWNS: readonly BoxDef[] = [
  { x: 24, y: 0.8, hw: 1.1, hh: 0.8 },
  { x: 29, y: 0.8, hw: 1.1, hh: 0.8 },
  { x: 35, y: 0.8, hw: 1.1, hh: 0.8 },
  { x: 40, y: 0.8, hw: 1.1, hh: 0.8 },
  { x: 21, y: 7.2, hw: 0.9, hh: 0.7 },
  { x: 43, y: 7.2, hw: 0.9, hh: 0.7 },
];
export const TEAM_SPAWN_X: readonly [number, number] = [12, 52]; // 40 m apart
