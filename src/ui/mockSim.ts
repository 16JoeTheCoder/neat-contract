import { PRESETS } from '../shared/catalog';
import type { SimControllerAPI, SimSnapshot } from '../shared/contracts';
export function createMockSim(): SimControllerAPI {
  const snap: SimSnapshot = {
    tick: 0, simTimeSec: 0, speed: 1, actualSpeed: 1, mode: 'TARGET_DRILL', curriculumStage: 1, generation: 0, peakFitness: 0, avgFitness: 0,
    fitnessHistory: [], focusMatchId: 0, mechs: [], projectiles: [], covers: [], debris: [], events: [], isMock: true, nonFiniteCount: 0,
    settings: { paused: false, popSize: 32, autoTrain: true, showdownBudget: 120000, ghostReady: false, doctrine: ['BALANCED', 'SNIPER'], blueprints: [PRESETS.soldier, PRESETS.heavy] },
  };
  const ok = () => ({ ok: true });
  return {
    setSpeed() {}, setPaused() {}, setMode() {}, setPopSize() {}, setDoctrine() {}, selectMech() {}, toggleManualPilot() {}, setManualInput() {},
    deployBlueprint: ok, setShowdownBudget: ok, triggerAutoTrain() {}, exportSelectedGenome: () => null, importGenome() {}, getSnapshot: () => snap, debugDamage() {},
  };
}
