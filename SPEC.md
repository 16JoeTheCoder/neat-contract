# 2D Modular NEAT Mech Game: Pass 1 Super Pass Spec v3

> Lead: Claude Opus 5.6 Medium. Builders: four Claude Sonnet 5.6 Medium. Checks: Claude Haiku 5.5 (verifier), Claude Sonnet 5.6 (art judge).
> Mode: BUILD NOW. Do not wait for approval.

## 0. Kickoff (Lead)
Start building immediately. Spend one short pass on this spec; fix defects yourself, record each in `decision.md`, and keep going. Stop only for a decision that cannot be undone. Do not post a plan and wait.

## 1. Vision
A side-view 2D modular mech engineering, physics combat and NEAT neuroevolution simulator: TypeScript, Vite, PixiJS v8, deterministic Rapier2D.

The player is Commander (build mechs from 5 sockets, tune 3 sliders, evolve 16/32/50 units at 1x/5x/10x, inspect brains and rays, run cost-matched Showdowns) and Test Pilot (`Tab` takes over any live mech; `Tab` again returns it to NEAT).

Pass 1 (all of it ships): sandbox proving ground, 5-socket editor, 3 tuning sliders, damage/recoil/shearing, crawling turret wreck, destructible cover, 2-Corner Showdown, 4-stage curriculum, Hall-of-Fame, ghost sparring, offline pretrainer. Silent (no audio).
Deferred: Phase 2 contractor economy (Pass 1 already tracks $ cost, mass, power, $/kill), Phase 3 war map, biomes, Kaiju.

## 2. Agents and ownership
No two agents write the same file. Peak concurrency: Lead + 4 builders. Six sub-agent spawns in total (continue the same agent for fixes; do not spawn more).

| When | Agent | Owns | May read |
|---|---|---|---|
| Phase 0 onward | Lead (Opus): coordination, sim | root config, `firebase.json`, `.gitignore`, `index.html`, `PLAN.md`, `decision.md`, `log.md`, `SETUP.md`, `DESIGN.md`, `art/**` (reference images, read-only for others), `src/shared/**`, `src/sim/**`, `scripts/verify.ts`, `src/main.ts` | everything |
| Phase 1 | N (Sonnet): NEAT, training | `src/neat/**`, `scripts/pretrain.ts`, `public/genomes/**` | `src/shared/**`, own |
| Phase 1 | A (Sonnet): art baker | `art3d/**`, `scripts/bake.ts`, `public/atlas/**` | `src/shared/**`, `DESIGN.md`, `art/**`, own |
| Phase 1 | R (Sonnet): renderer, animation | `src/render/**`, `gallery.html` | `src/shared/**`, `DESIGN.md`, `art/**`, `public/atlas/**`, own |
| Phase 1 | U (Sonnet): editor, HUD, input | `src/ui/**` (includes `mockSim.ts`), `src/styles/**` | `src/shared/**`, `DESIGN.md`, `art/**`, own |
| Phase 3 | V (Haiku): verifier | `tests/**`, `playwright.config.ts` | everything, read-only |
| Phase 3 | J (Sonnet, fresh, never A, R or U): art judge | nothing; reports only | `DESIGN.md`, `art/**`, screenshots |

**Seams, frozen in Phase 0** so no builder waits on another:
- `src/shared/match.ts`: `MatchEnv { reset(cfg: MatchConfig): void; sense(out: Float32Array): void; step(action: Float32Array): boolean; result(): MatchResult }`. `sense` and `step` use the SensorUUID and ActionUUID order; `step` returns true when the match ends. Lead defines `MatchConfig` (seed, stage, blueprints) and `MatchResult` (every fitness term) there. N builds against a fake MatchEnv in `src/neat/`.
- `src/shared/render.ts`: `ArenaRenderer { mount(el): Promise<void>; draw(s: SimSnapshot): void; screenToWorld(x, y): {x, y}; pick(x, y): number | null; setView(zoom, panX, panY): void; preview(el, bp: MechBlueprint): void }`. U uses a stub until R delivers.
- `src/shared/brain.ts` (Lead writes the whole implementation in Phase 0): `SENSOR_IDS`, `ACTION_IDS` (runtime order), `compileGenome(g): { forward(input, output, activations?): void }`. Used by sim opponents, showdown, training and `nodeActivations`. `step` takes raw tanh outputs and applies thresholds itself.
- `src/sim/env.ts`: `createMatchEnv(): Promise<MatchEnv>` (awaits Rapier; runs in Node and workers). Lead stubs it in Phase 0; the pretrainer imports it from that path. `MatchConfig` = seed, stage, scenario, learner blueprint, opponent blueprint, opponent genome or script id, sideSwap, ghost frames. `MatchResult` = damage fraction dealt and taken, modules sheared, kill, win, inRangeTicks, aimTicks, dodges, wastedShots, idleTicks, ticks.
- `src/shared/trainer.ts`: `Trainer { ask(): EvalJob[]; tell(results: MatchResult[]): void; stats(); champion(archetype); save(): string; load(data: string): void }`; `EvalJob` = genome + MatchConfig. N owns population, fitness, doctrine weights, curriculum and Hall-of-Fame, exported as `createTrainer()` from `src/neat/index.ts`. Lead owns workers, execution, generation turnover, live view and localStorage (main thread only).
- `src/shared/atlas.ts` (frozen): manifest type for `public/atlas/atlas.json` plus image pages. Each entry: moduleId, part (`torso`|`thigh`|`shin`|`foot`|`weapon`|`thruster`|`sensor`), team (0|1; renderer uses team % 2), facing (1|-1), frame rect, pivot, size in metres, muzzle and nozzle points. Leg entries are per segment with `joint` (proximal end, equals pivot) and `end` (distal) in metres. No placeholder files are committed: R's `src/render/placeholder.ts` generates rectangles for any missing file or entry, so R never waits for A.
- Entry points: `createRenderer(): ArenaRenderer` in `src/render/index.ts`; `mountUI(root, api, renderer)` in `src/ui/index.ts`; `createTrainer()` as above. Lead writes placeholders in Phase 0, then ownership passes to N, R, U. `main.ts` owns the frame loop (`renderer.draw(api.getSnapshot())`); `?mock=1` selects mockSim.
- Renderer units: `screenToWorld` and `pick` take CSS px relative to the mount element; `setView` takes zoom (1 = whole arena fits) and camera centre in world metres; `preview` is idempotent per element; add `destroy()`; use `resizeTo: el`. R builds its own snapshot fixtures for the gallery.
- Lead writes workers and the SimControllerAPI host in `src/sim/`.

**Contract change rule:** `src/shared/**` is frozen after Phase 0. A builder who needs a change sends the Lead the file, diff and reason, then carries on with other items. Only the Lead edits, notifies affected agents and logs it. No local workarounds or duplicate types.
**Git:** only the Lead commits. Builders never run git. Only the Lead adds dependencies.
**Builder done (Phase 1):** no `tsc` errors in its own paths (others may be half written). N runs a `tsx` script on its fake env; A runs `npm run bake`; R opens `/gallery.html`; U opens `/?mock=1`.
**Fix loop:** V and J report; the Lead routes each failure to its owner; max 3 rounds (art: 2), then report what still fails.

## 3. Stack and runtime
- TypeScript `strict`, Vite, `tsx`, Playwright. `pixi.js ^8.22.0`, `@dimforge/rapier2d-deterministic-compat ^0.21.0`. Commit the lockfile.
- **The repo root is the app root.** `package.json` sits at the root; no nested app folder. `npm install && npm run dev` from a fresh clone must serve a working page with no console errors, at the end of every phase. It must not require `pretrain` first.
- Dev dependencies added by Lead in Phase 0: `three`, `@types/three`, `@fontsource/saira-condensed`, `@fontsource/ibm-plex-mono`. `three` is used only by the offline bake, never imported under `src/`.
- Scripts: `bake` (`tsx scripts/bake.ts`: headless Chromium via Playwright renders `art3d/` to `public/atlas/`; outputs are committed), `dev` (vite), `build` (`tsc --noEmit && vite build`), `pretrain` (`tsx scripts/pretrain.ts`), `test` (`playwright test`).
- PixiJS v8 only: `await app.init({ preference: 'webgpu', antialias: true, resizeTo: el, autoDensity: true, resolution: devicePixelRatio })` (WebGL fallback must work), `app.canvas`, `.rect().fill()`, `Sprite` for mech parts. No v7 APIs.
- **Simulation runs in Web Workers** (`new Worker(new URL(..., import.meta.url), { type: 'module' })`), never on the render thread. Pool size `max(1, hardwareConcurrency - 1)`.
- `FIXED_DT = 1/60`. Speed 1x/5x/10x is a target tick rate; if the machine cannot keep it, drop sim rate, never frame rate, and show the actual multiplier.
- **Determinism:** all randomness from one seeded PRNG (`src/shared/rng.ts`, mulberry32). No `Math.random`, `Date.now` or wall-clock in `sim/` or `neat/`. Match seed = hash(runSeed, generation, genomeIndex, matchIndex). Iterate in stable id order. Results must not depend on worker count.
- Camera: side view, +x right, +y UP, floor y = 0, gravity (0, -18). Renderer: `(x * PPM, (ARENA_H - y) * PPM)`.

## 4. Units
1 mass unit = 1 tonne. Set each collider's mass explicitly so Rapier body mass equals catalog tonnes. Forces are kN, impulses kN·s, lengths m. Weight = mass × 18.

## 5. Contracts (`src/shared/contracts.ts`, `rng.ts`)

```ts
export const ARENA_WIDTH_M = 64, ARENA_HEIGHT_M = 28, GRAVITY_Y = -18;
export const FIXED_DT = 1 / 60;
export const MAX_DEBRIS_BODIES = 40, MAX_PROJECTILES = 128; // per world
export const MATCH_TICKS = 900;            // 15 s training match
export const SHOWDOWN_ROUND_TICKS = 3600;  // 60 s
export const MAX_UNITS_PER_SIDE = 16;

// Rapier interaction groups: (membership << 16) | filter. A pair interacts only if both filters accept.
export const COL_WORLD = 0x0001, COL_COVER = 0x0002, COL_MECH = 0x0004, COL_DEBRIS = 0x0008;
export const GROUPS = {
  world:  (COL_WORLD  << 16) | (COL_MECH | COL_COVER | COL_DEBRIS),
  cover:  (COL_COVER  << 16) | (COL_WORLD | COL_COVER | COL_MECH | COL_DEBRIS),
  mech:   (COL_MECH   << 16) | (COL_WORLD | COL_COVER | COL_MECH),
  debris: (COL_DEBRIS << 16) | (COL_WORLD | COL_COVER),
} as const;

export type SocketType = 'torso' | 'legs' | 'thruster' | 'weapon' | 'sensor';
export type WeaponKind = 'autocannon' | 'railgun' | 'missiles' | 'blade';
export type DoctrinePreset = 'BALANCED' | 'AGGRESSIVE' | 'SNIPER' | 'EVASIVE';
export type ArenaMode = 'SHOWDOWN_2C' | 'TARGET_DRILL' | 'DODGE_DRILL' | 'FFA' | 'SQUAD_RVB' | 'GHOST_SPAR';
export type SimSpeed = 1 | 5 | 10;
export type PopSize = 16 | 32 | 50;
export type CurriculumStage = 1 | 2 | 3 | 4;
export type TeamId = number; // FFA: one per mech; otherwise 0 or 1

export interface TuningSliders { armorPlating: number; thrusterOutput: number; weaponOverclock: number; } // each 0.5..1.5

export interface MechBlueprint {
  id: string; name: string; // max 12 chars
  torsoId: string; legsId: string; thrusterId: string; weaponId: string; sensorId: string;
  tuning: TuningSliders; doctrine: DoctrinePreset; genomeId?: string;
}

export interface ModuleSpec {
  id: string; label: string; socket: SocketType;
  cost: number; mass: number;
  powerDraw: number;          // MW; 0 for torsos
  powerOutput?: number;       // torsos
  maxMassCapacity?: number;   // torsos
  hp: number;
  shearThreshold: number;     // single-hit shear score that detaches the module (torso: Infinity)
  halfW: number; halfH: number; // m; sim colliders AND renderer use these
  walkSpeed?: number; jumpImpulse?: number;
  thrustForce?: number; sustainedFlight?: boolean; thrustHeatPerSec?: number;
  weaponKind?: WeaponKind; damage?: number; fireRate?: number; projSpeed?: number; range?: number;
  recoilImpulse?: number; shearMultiplier?: number; splashRadius?: number; heatPerShot?: number;
  sensorRays?: 4 | 6 | 8; sensorRange?: number; lungeImpulse?: number; // blade
  shapeVariant: 'light'|'medium'|'heavy'|'wing'|'quad'|'blade'|'rail'|'auto'|'missile';
}

export interface DerivedBlueprintStats {
  totalCost: number; totalMass: number; massCapacity: number;
  powerUsed: number; powerCapacity: number; isValid: boolean;
  estimatedDps: number; totalHp: number;
}

export type SensorUUID =
  | 'IN_TARGET_SIN' | 'IN_TARGET_COS' | 'IN_TARGET_DIST'
  | 'IN_THREAT0_DX' | 'IN_THREAT0_DY' | 'IN_THREAT1_DX' | 'IN_THREAT1_DY'
  | 'IN_VEL_X' | 'IN_VEL_Y' | 'IN_HP_RATIO' | 'IN_HEAT_RATIO' | 'IN_LEGS_INTACT'
  | 'IN_RAY_0' | 'IN_RAY_1' | 'IN_RAY_2' | 'IN_RAY_3' | 'IN_RAY_4' | 'IN_RAY_5' | 'IN_RAY_6' | 'IN_RAY_7'; // 20
export type ActionUUID = 'OUT_MOVE_X' | 'OUT_THRUST' | 'OUT_AIM_OFFSET' | 'OUT_FIRE' | 'OUT_DASH';

export interface SerializedGenome {
  version: 1; id: string; archetype: string; generation: number; fitness: number;
  nodes: Array<{ id: number; type: 'in'|'hidden'|'out'; uuid?: SensorUUID|ActionUUID; bias: number }>;
  conns: Array<{ innov: number; inId: number; outId: number; weight: number; enabled: boolean }>;
}

export interface ModulePose { socket: SocketType; moduleId: string; x: number; y: number; angle: number; hpRatio: number; attached: boolean; }
export interface RayHitSnapshot { x1: number; y1: number; x2: number; y2: number; hitType: 'wall'|'enemy'|'proj'|'none'; }

export interface MechSnapshot {
  id: number; matchId: number; team: TeamId; name: string; blueprintId: string; tuning: TuningSliders;
  x: number; y: number; vx: number; vy: number; grounded: boolean; angle: number; facing: 1 | -1; aimAngle: number;
  hpRatio: number; heatRatio: number; overheated: boolean;
  isAlive: boolean; isCrawlingWreck: boolean; isManualPilot: boolean; isSelected: boolean;
  thrustIntensity: number; muzzleFlash: number; shotsFired: number; fitness: number; generation: number;
  modules: ModulePose[]; rayHits?: RayHitSnapshot[];
}
export interface ProjectileSnapshot { id: number; matchId: number; team: TeamId; kind: WeaponKind; x: number; y: number; vx: number; vy: number; }
export interface CoverSnapshot { id: number; matchId: number; x: number; y: number; w: number; h: number; angle: number; hpRatio: number; }
export interface DebrisSnapshot { id: number; matchId: number; team: TeamId; moduleId: string; x: number; y: number; angle: number; alpha: number; }
export interface SimEvent { type: 'fire'|'hit'|'shear'|'explode'|'coverBreak'; matchId: number; tick: number; x: number; y: number; x2?: number; y2?: number; kind?: WeaponKind; }

export interface ShowdownTelemetry {
  budgetPerSide: number; round: number;
  teamACount: number; teamBCount: number; teamAAlive: number; teamBAlive: number;
  teamAWins: number; teamBWins: number; draws: number;
  teamAUnspent: number; teamBUnspent: number;
  teamACostPerKill: number | null; teamBCostPerKill: number | null; // null when no kills
  teamALimbsLost: number; teamBLimbsLost: number;
  teamANodeEfficiency: number; teamBNodeEfficiency: number; // damage dealt / (hidden + output nodes)
}

export interface SimSnapshot {
  tick: number; simTimeSec: number; speed: SimSpeed; actualSpeed: number; mode: ArenaMode;
  curriculumStage: CurriculumStage; generation: number; peakFitness: number; avgFitness: number;
  fitnessHistory: number[]; // last 40
  focusMatchId: number;
  mechs: MechSnapshot[]; projectiles: ProjectileSnapshot[]; covers: CoverSnapshot[]; debris: DebrisSnapshot[];
  events: SimEvent[]; // since previous snapshot, focus match only
  isMock: boolean; nonFiniteCount: number; // nonFiniteCount: cumulative rejected states
  settings: { paused: boolean; popSize: PopSize; autoTrain: boolean; showdownBudget: number; ghostReady: boolean;
    doctrine: [DoctrinePreset, DoctrinePreset]; blueprints: [MechBlueprint, MechBlueprint]; }; // [A, B]
  selectedBrain?: { genome: SerializedGenome; nodeActivations: Record<number, number> };
  showdown?: ShowdownTelemetry;
}

export interface ManualInputState { moveX: -1|0|1; thrust: boolean; dash: boolean; fire: boolean; aimWorldX: number; aimWorldY: number; }

// Implemented on the main thread as a proxy to the workers. U builds against this and mockSim.ts.
export interface SimControllerAPI {
  setSpeed(s: SimSpeed): void; setPaused(p: boolean): void; setMode(m: ArenaMode): void;
  setPopSize(n: PopSize): void; // applies at next generation
  setDoctrine(team: 0|1, d: DoctrinePreset): void;
  selectMech(id: number | null): void; // also sets focusMatchId
  toggleManualPilot(): void; setManualInput(i: ManualInputState): void;
  deployBlueprint(team: 0|1, bp: MechBlueprint): { ok: boolean; reason?: string }; // validates on caller side
  setShowdownBudget(budget: number): { ok: boolean; reason?: string };
  triggerAutoTrain(enabled: boolean): void;
  exportSelectedGenome(): SerializedGenome | null;
  importGenome(team: 0|1, g: SerializedGenome): void;
  getSnapshot(): SimSnapshot; // latest received; never blocks
  debugDamage(mechId: number, socket: SocketType, amount: number): void; // tests
}
```
In dev and test builds, `main.ts` exposes the API as `window.__sim`.

## 6. Catalog (`src/shared/catalog.ts`)
Holds modules, `computeBlueprintStats`, presets, socket anchors and static arena layout (walls, ceiling at y = 28, catwalks at y = 6.5, cover spawns, team spawns 40 m apart) so sim and renderer read the same numbers.

| id (label) | $ | T | MW | HP | Shear | halfW x halfH | Stats |
|---|---|---|---|---|---|---|---|
| torso_light (SCOUT CORE) | 12000 | 4.0 | out 34 | 160 | ∞ | 0.7x0.8 | cap 16 T |
| torso_mid (STRIKER CORE) | 20000 | 7.5 | out 36 | 280 | ∞ | 0.9x1.0 | cap 24 T |
| torso_heavy (TITAN CORE) | 35000 | 14.0 | out 52 | 520 | ∞ | 1.2x1.25 | cap 42 T |
| legs_biped (BIPED STRIDER) | 8000 | 3.0 | 4 | 110 | 85 | 0.6x0.9 | walk 9.5, jump 190 |
| legs_heavy (QUAD STOMPER) | 16000 | 8.0 | 7 | 260 | 180 | 1.3x0.8 | walk 5.2, jump 260 |
| legs_skid (AERO SKIDS) | 9000 | 2.0 | 3 | 90 | 75 | 0.9x0.4 | walk 7.0, jump 165 |
| thruster_jump (HOP PACK) | 5000 | 1.5 | 5 | 80 | 70 | 0.35x0.6 | 170 kN, 15 heat/s |
| thruster_heavy (BOOST RIG) | 10000 | 3.5 | 9 | 140 | 120 | 0.5x0.8 | 420 kN, 18 heat/s |
| thruster_wing (VECTOR WINGS) | 18000 | 2.5 | 14 | 100 | 80 | 0.9x0.35 | 335 kN, flight, 30 heat/s |
| wpn_auto (AUTOCANNON) | 7000 | 2.5 | 6 | 100 | 90 | 0.8x0.25 | 14 dmg, 6.5/s, 48 m/s, recoil 3.5, heat 4, range 30 |
| wpn_rail (RAILGUN) | 18000 | 5.0 | 14 | 120 | 110 | 1.3x0.3 | 75 dmg, 0.7/s, 110 m/s, recoil 26, shear 1.8, heat 28, range 60 |
| wpn_missile (MICRO-POD) | 14000 | 4.0 | 9 | 95 | 85 | 0.6x0.5 | 32 dmg, 1.4/s, 26 m/s, splash 3.2, recoil 8, heat 16, range 35 |
| wpn_blade (PLASMA RAM) | 9000 | 2.0 | 8 | 150 | 150 | 0.9x0.3 | 55 dmg, 2.2/s, lungeImpulse 100, recoil 0, heat 10, range 2.5 from blade tip |
| sns_basic (OPTIC POD) | 3000 | 0.5 | 2 | 60 | 60 | 0.3x0.25 | 4 rays, 22 m |
| sns_tac (LIDAR ARRAY) | 8000 | 1.2 | 5 | 80 | 70 | 0.4x0.3 | 6 rays, 36 m |
| sns_wide (AEGIS RADAR) | 15000 | 2.0 | 9 | 100 | 80 | 0.55x0.35 | 8 rays, 52 m |

Socket anchors (module centre relative to torso centre, facing +1; mirror x for -1): legs `(0, -(torso.halfH + legs.halfH))`, thruster `(-(torso.halfW + t.halfW), 0.2)`, weapon `(torso.halfW + w.halfW, 0.1)` pivoting at its inner end, sensor `(0, torso.halfH + s.halfH)`.

Presets (all must pass `isValid`; a unit test asserts it):
- SOLDIER-M1: mid, biped, jump, auto, tac. Sliders 1.0. BALANCED. genome soldier. (15.7 T, 20 MW)
- HEAVY-H1: heavy torso/legs/thruster, rail, wide. armor 1.2. SNIPER. genome heavy. (34.5 T, 39 MW)
- VIPER-F1: light, skid, wing, missile, tac. thruster 1.2. EVASIVE. genome flying. (13.7 T, 31.7 MW)

Sliders (s):
- armorPlating: HP and shearThreshold × s; mass of every module × (0.7 + 0.3s).
- thrusterOutput: thrust × s; thruster MW and heat × (0.75 + 0.25s).
- weaponOverclock: fireRate and projSpeed × s; recoil and heat × (0.7 + 0.3s).

Heat: capacity 100, dissipation 20/s. At 100, weapon and thrusters lock for 1.5 s.

## 7. Simulation (Lead)
**Body:** one dynamic rigid body per mech with one collider per attached module. No joints inside a mech. Linear damping ≥ 0.2, angular ≥ 2.5, velocity capped at 60 m/s; reject non-finite state (kill and log, never propagate).
**Projectiles:** not rigid bodies. Each tick, cast along the segment travelled (no tunnelling), skipping the shooter's team. No gravity; expire at weapon range. Blade hits if the nearest enemy collider is within range of the blade tip and inside a 45° cone, applying lungeImpulse toward the target. Missile splash hits each enemy once, on its nearest module, with linear falloff. No self or friendly damage.
**Damage:** a hit lowers that module's HP (sensor/weapon/leg/thruster/torso). It detaches when HP ≤ 0 OR damage × shearMultiplier ≥ shearThreshold. On detach: remove the collider, recompute mass, spawn pooled debris (FIFO cap), disable the capability (no sensor: rays read 0; no weapon: cannot fire; no thruster: no thrust/dash). A sheared module's remaining HP counts as removed; hpRatio is always over spawn HP. Mech dies when torso HP ≤ 0.
**Crawling wreck:** legs gone and torso alive: no walk/jump/upright torque; aim at 50% turn rate; keeps firing.
**Controller:** upright PD when legs intact; grounded ray; walk force toward moveX × walkSpeed; jump impulse on thrust while grounded; while thrust stays held, sustainedFlight thrusters push continuously and others give one 0.6 s burst per airtime; dash is a 0.25 s burst at 2x thrust in the moveX direction, 1.5 s cooldown, with walk control suspended; facing follows target; base aim at nearest enemy plus OUT_AIM_OFFSET × 0.45 rad, turn rate 4 rad/s.
**Arena:** walls, two catwalks at y = 6.5 (reachable by soldier and flyer, not the heavy), 6 pushable cover blocks (180 HP, cracked < 50%, shatter at 0). TARGET_DRILL: static unarmed dummy (torso_mid + legs_heavy). DODGE_DRILL: turret that records damage but never dies, firing autocannon shots at 1.5/s on a seeded pattern. FFA: every mech its own team. SQUAD_RVB: two equal squads.

## 8. NEAT and match rules (N: learning; Lead: execution and sim)
**NEAT never controls joints or balance.** It outputs only move, thrust, aim, fire and dash. The controller in §7 moves the body; legs are animation only (§9). Keep it that way.
**Who plays:** blueprint A is the learner and owns the population; blueprint B is the opponent body. DEPLOY A/B swaps them at the next generation.

| Stage | Scenario | Opponent | Pass, of 10 seeds |
|---|---|---|---|
| 1 | TARGET_DRILL, 40 m away | dummy | destroyed in ≥ 8 |
| 2 | DODGE_DRILL | turret | survive with ≥ 10% turret max HP dealt in ≥ 6 |
| 3 | cover and catwalks | B, scripted | win ≥ 6 |
| 4 | self-play | B with champion or Hall-of-Fame brain | none (final) |

**Mode precedence:** with AUTO-TRAIN on, the stage picks the scenario; choosing a mode turns AUTO-TRAIN off. Off: TARGET, DODGE and GHOST evolve on that scenario without promotion. FFA, SQUAD (popSize/2 per side) and SHOWDOWN are exhibitions using champion brains, with no evolution. Log a calibration run for every stage.
**Evaluation:** each genome fights in its own isolated match world (1 learner vs 1 opponent), 2 matches per genome with sides swapped, seeded. Fitness is the mean. A match ends on death or MATCH_TICKS.
**Live view:** the first match of every genome runs in lockstep across workers; finished ones hold their last frame until the generation turns. All share one layout, so the renderer overlays every learner in one arena: focus match drawn solid with its covers and opponent, others translucent. The player still watches the whole population.
**Manual pilot:** the piloted match detaches from the generation (no timeout; training continues) and lasts until Tab or death. Its genome keeps its previous score.
**Algorithm:** feed-forward only; global innovation numbers; speciation (c1 = 1, c2 = 1, c3 = 0.4, threshold 3.0, adjusted toward 4 to 6 species); crossover 75%; weight mutate 80%; add-connection 5%; add-node 3%; toggle 1%; top genome of each species with 5+ members kept; bottom 50% culled. Start with inputs fully connected to outputs, small random weights.
**Frame:** every x value in inputs and actions is multiplied by facing, so +x means "toward where I face". Ghost input is recorded in this frame.
**Outputs:** tanh. MOVE_X and AIM_OFFSET use [-1, 1] (+ aim is up). THRUST, FIRE and DASH map to [0, 1] with thresholds 0.5, 0.5, 0.65. Hidden nodes use tanh.
**Inputs** (all in [-1, 1] or [0, 1], egocentric): target sin/cos/distance; 2 nearest closing enemy projectiles (dx, dy)/20 m, else 0; velocity/20; hp; heat; legsIntact; 8 ray slots as **proximity** = 1 - dist/sensorRange, so 0 means clear and missing rays zero-fill safely. Rays fan evenly over 180° around facing. Compile to flat Float32Array; no allocation per forward pass.
**Fitness per match** (floored at 0):
- 100 × fraction of enemy total HP removed; +35 per module sheared; +100 kill
- -40 × fraction of own HP lost
- shaping, capped at +30: +0.02/tick in weapon range (0.6 to 1.0 × range, blade: inside range), +0.03/tick aim error < 15°
- +3 per projectile dodged (passed < 1.8 m, once each), capped +30
- -0.2 per shot that expires or hits world/cover without damaging an enemy
- -0.08/tick after 2 s below 0.25 m/s, capped at -20; not applied to wrecks or within 2 s of dealing damage
Doctrines are multipliers on these terms: AGGRESSIVE damage 1.3, range target 0.3 to 0.6; SNIPER aim 1.5, waste 2; EVASIVE dodge 2, own-HP 1.5.
**Curriculum:** promote when the champion passes its stage test (table above) for 2 consecutive generations, never on raw fitness. Stage 4: 40% of matches against Hall-of-Fame (top 2 every 5 generations, max 12, FIFO).
**Scripted opponents** live in `src/sim/scripted.ts`.
**Ghost sparring:** record the last 1800 ticks of manual input and replay it (looped) on the opponent. Disabled until a recording exists.
**Showdown:** one world, team vs team. Count = min(16, floor(budget / cost)); if 0, refuse with a reason. Default $120,000. Unspent is shown. Rounds repeat with new seeds; timeout is a draw. No evolution during Showdown.
**Persistence:** champions per archetype in localStorage (wrap in try/catch); export/import JSON; import validates version and UUIDs.
**Pretrainer:** `worker_threads`, `--out <dir>` (default `public/genomes`), also writes `report.json` (time, per-archetype stage-1 score and mean fitness at gen 1 and 30), pop 32, 30 generations each for soldier, heavy, flying; writes `public/genomes/*.genome.json`, which are committed. Target under 5 minutes; print the real time and each champion's stage-test score at generation 1 and 30. If files are missing or invalid, the app starts from random genomes and says nothing fatal.

## 9. Visuals and UI (A, R, U)
**Style:** `DESIGN.md` and `art/reference-*.jpg`. `reference-ingame.jpg` is the bar for the game canvas. The HUD and hangar images set UI layout and mood only; their 3D perspective and lighting are NOT to be reproduced.
**The game is 2D.** PixiJS sprites, shapes and additive blending. No 3D engine at runtime.
**Art (A):** `art3d/reference-scene.js` is the source that made the reference. Use it as a starting point: orthographic side bake (yaw about 0.22 rad), transparent background, both facings baked separately (no mirroring of numbers or light). Bake one part per sprite so limbs can move. All 16 modules, both team colours. Slim: long legs, visible knees and gaps, no cables over joints, one weapon arm. Fit each part to its catalog halfW/halfH, overhang at most 15%. Legs: standing hip-to-sole = 2 x halfH; thigh = shin = 0.55 x (2 x halfH - foot height), so knees stay bent; export these in the manifest and R reads them. The reference scene uses bare `three` imports, one monolithic mech and only two weapons: `bake.ts` serves `art3d/` with Vite `createServer` and launches Chromium with `--use-angle=swiftshader`; write one builder per module, reusing its helpers. Bake at 96 px/m, atlas pages at most 2048 x 2048, total under 6 MB.
**Animation (R):** no frame sheets. Each leg is thigh, shin and foot posed by two-bone IK from `legPose(prev: LegState, input: LegInput, dt): LegState`, pure with no Pixi imports, in `src/render/anim.ts`; input holds x, y, vx, grounded, angle, and dt comes from `simTimeSec`. When actualSpeed > 1.5, skip foot planting and play a cycle capped at 4 steps/s (the drift test applies at 1x). Planted foot stays put while the body moves; step when it falls out of reach; tuck when airborne; settle when idle; quad uses four legs in diagonal pairs; skids do not step. Weapon rotates to aimAngle about its socket and kicks on fire. Thruster flame scales with thrustIntensity. Sheared parts vanish from the mech and show as debris. Interpolate between snapshots so motion is smooth at any refresh rate. `draw` can receive the same snapshot twice: consume `events` once per new `tick`; reset interpolation when tick decreases or mech ids change.
**Camera (R):** default frames the focus mech and its opponent, smoothed, clamped between 1x (whole arena) and 3x, keeping clear of the HUD. R alone handles wheel, middle/right drag (suppress the context menu) and F on the mount element; U handles the other keys and left click. The HUD root is `pointer-events:none`, controls `auto`. R keeps fixed insets: top 72 px, bottom 200 px (scaled down on narrow screens). Wheel zooms toward the cursor, drag pans, F resumes follow. Sprites stay sharp at 3x.
**Performance:** shared textures, update transforms only, pooled FX. Off-focus mechs are translucent and may skip IK below 1.2x zoom. At 5x/10x drop rain, micro-particles and shake.
**Gallery:** R builds `gallery.html`: all modules, 3 presets, slider extremes, both teams, a live walk/jump/fire loop for each legs type, and a 32-mech crowd.
**UI (U):** editor drawer with live preview, tabs TORSO/LEGS/THRUST/WPN/SNS, sliders ARMOR/THRUST/CLOCK, bars MASS/PWR/COST/HP/DPS, red + disabled DEPLOY if invalid, preset buttons, DEPLOY A / DEPLOY B. HUD: max 2 words per label, no tooltips. Top: speed, pop, mode (2C SHOWDOWN, TARGET, DODGE, FFA, SQUAD, GHOST), GEN, STAGE, AUTO-TRAIN, EDITOR. Bottom-left (toggle): live network graph, 4 doctrine chips. Bottom-right: fitness sparkline, [TAB] PILOT, $/KILL, WIN %, LIMBS. HUD must not cover the focus mechs at 1440x900. U starts against `src/ui/mockSim.ts`.
**Input:** WASD, Shift dash, mouse aim, click fire, Tab pilot (preventDefault), click mech to inspect. Ignore game keys while a form control has focus. Controls carry `data-testid` (`speed-10`, `pop-32`, `editor-open`, `wpn-wpn_rail`, `slider-armor`, `deploy-a`, ...).
**Art judging (J):** screenshots at 1440x900 and 390x844 plus a 12-frame walk strip from the gallery; score 1 to 5 on silhouette, part recognisability, team distinction, limb motion readability, match to `reference-ingame.jpg`, clutter at 32 mechs. Under 4 gets a named fix. The user has final say.

## 10. Verifier (V, Haiku)
In order, fail fast with file:line:
1. `npx tsc --noEmit`: 0 errors.
2. `npm run build`: clean.
3. Every preset `isValid`; `npx tsx scripts/verify.ts --seed 1 --ticks 600 --workers N` (Lead writes it; prints a state hash) gives the same hash twice and for N = 1 and 2.
4. `npm run pretrain -- --out <tmp dir>` (never overwrite committed genomes): 3 valid genomes; per archetype, gen-30 stage-1 score ≥ 8/10, above gen 1 unless gen 1 was already ≥ 8, and mean population fitness rose.
5. Playwright against `npm run dev`: no console errors; `isMock === false`; canvas non-blank; 32 pop at 10x for 300+ ticks with `nonFiniteCount === 0` and debris ≤ 40 per world; editor swap to RAILGUN + ARMOR 1.4 + DEPLOY A changes mass and cost and the live mech; `debugDamage` on legs gives `isCrawlingWreck` and `shotsFired` still rises, torso damage kills; Tab + D moves the mech, Tab returns control.
6. Animation (`tests/anim.spec.ts` on `legPose`): all outputs finite; bone lengths constant; over a 5 s walk at full speed a planted foot drifts < 0.1 m and both legs step; airborne tucks; zoom in, zoom out and follow work with no console errors.
FPS is measured and reported, not a gate (headless GPU is unreliable).

## 11. Repo docs and delivery
- `decision.md` (for the user): each mid-build decision, one short entry: what, why, what changes for him.
- `log.md` (for agents): current phase, done, next, open issues. Read it first on every start; update after each phase.
- `SETUP.md`: local run; agentic deployment for BOTH Cloudflare and Firebase (static `dist/`). Before any Firebase load or use, state the account and project being assumed.
- After building: print in plain text the context and a ready-to-paste prompt for the deployment agent. Do not deploy yourself.
- If a git remote exists, push a branch, open a PR and stop. Never wait for the merge.
- Lean code. Skip work that is slow or token-heavy and does not improve the game or information.

## 12. Phases
- **0 (Lead alone, keep it short):** scaffold, `src/shared/**` including both seams, `npm install`, placeholder entry points, `src/shared/atlas.ts` (DESIGN.md, art/ and art3d/reference-scene.js are already in the repo), docs, `npx playwright install chromium`. Gate: `npm run dev` and `tsc` pass. Freeze, commit.
- **1 (Lead, N, A, R, U in parallel; spawn all four at once):** Lead: sim. N: NEAT and pretrainer on the fake env. A: atlas bake. R: gallery, renderer, animation on the placeholder atlas, then A's. U: editor, HUD on the mock and renderer stub.
- **1 gate (Lead with N):** real MatchEnv into N; pretrain passes section 10 step 4. If not, fix sim or fitness: at most 3 tuning rounds, then record the scores in `log.md` and `decision.md` and continue.
- **2 (Lead):** workers, `main.ts`, genome loading. Commit.
- **3 (V and J in parallel, then fix loop):** section 10 and section 9 judging.

## 13. Cut
Audio, contractor economy, war map, Kaiju, sprite frame sheets, third-party art, tutorial modals, UI labels over 2 words.
