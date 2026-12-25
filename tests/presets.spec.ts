import { expect, test } from '@playwright/test';
import { computeBlueprintStats, PRESETS } from '../src/shared/catalog';

// SPEC section 6: mass (T) and power (MW) per preset. Cost is the sum of the module $ values in the table.
const EXPECTED = {
  soldier: { mass: 15.7, power: 20, cost: 48000 },
  heavy: { mass: 34.45, // spec rounds to 34.5
    power: 39, cost: 94000 },
  flying: { mass: 13.7, power: 31.7, cost: 61000 },
} as const;

for (const [id, want] of Object.entries(EXPECTED)) {
  test(`preset ${id} is valid with spec cost, mass and power`, () => {
    const st = computeBlueprintStats(PRESETS[id as keyof typeof PRESETS]);
    expect(st.isValid).toBe(true);
    expect(st.totalMass).toBeCloseTo(want.mass, 1);
    expect(st.powerUsed).toBeCloseTo(want.power, 1);
    expect(st.totalCost).toBe(want.cost);
  });
}
