import { describe, expect, it } from 'vitest';
import { defaultConfig, xpForLevel } from '../src/game/config';
import { EARLY_STEP_XP_SCALE, menuStepXp } from '../src/game/menuPace';
import { stepXpNeeded } from '../src/game/taco/tacoMenu';
import { pizzaStepXpNeeded } from '../src/game/pizza/pizzaMenu';

describe('early menu steps are faster (Taco Truck and Pizza Place)', () => {
  it('the early steps cost less, getting dearer step by step, and never more than before', () => {
    let prev = 0;
    for (let step = 1; step <= 9; step++) {
      const now = stepXpNeeded(defaultConfig, step);
      expect(now).toBeLessThanOrEqual(xpForLevel(defaultConfig, step)); // local level 1-10 on the early-game curve
      expect(now).toBeGreaterThan(prev);
      prev = now;
    }
  });
  it('the first Taco step is about a third of the local Level 1 cost', () => {
    expect(stepXpNeeded(defaultConfig, 1)).toBe(Math.round(xpForLevel(defaultConfig, 1) * 0.3));
    expect(stepXpNeeded(defaultConfig, 1)).toBeLessThan(xpForLevel(defaultConfig, 1) / 3 + 5);
  });
  it('Pizza uses the plain early-game curve for its local levels, and matches Taco once Taco\'s beginner discount ends (step 5+)', () => {
    for (let step = 1; step <= 9; step++) expect(pizzaStepXpNeeded(defaultConfig, step)).toBe(xpForLevel(defaultConfig, step));
    for (let step = 5; step <= 9; step++) expect(pizzaStepXpNeeded(defaultConfig, step)).toBe(stepXpNeeded(defaultConfig, step));
  });
  it('steps past the list cost the full amount and the scale is sane', () => {
    expect(menuStepXp(defaultConfig, 8, 22)).toBe(xpForLevel(defaultConfig, 22));
    for (const f of EARLY_STEP_XP_SCALE) expect(f).toBeGreaterThan(0.2), expect(f).toBeLessThanOrEqual(1);
  });
  it('the global Lv curve is untouched', () => {
    expect(xpForLevel(defaultConfig, 15)).toBe(1300);
    expect(xpForLevel(defaultConfig, 30)).toBe(2500);
  });
});
