import { xpForLevel, type GameConfig } from '../config';
import type { TacoRamp } from '../taco/tacoConfig';
import type { PizzaConfig } from './pizzaConfig';

// The Pizza Place's own "menu step": which dishes are on the menu and how busy the shop is. Separate from the global Lv on purpose: someone who buys it at
// Lv 30 or more still starts at step 1. Global Lv, XP and coins are shared and untouched: the same XP counts for every restaurant.

export const MAX_PIZZA_STEP = 10;

/** Pizza Place uses its own early-game level curve; local Level 1 maps to the Diner's Level 1 customer pacing. */
export const PIZZA_LEVEL_BASE = 0;

export function clampPizzaStep(step: number): number {
  if (!Number.isFinite(step)) return 1;
  return Math.max(1, Math.min(MAX_PIZZA_STEP, Math.floor(step)));
}
export const pizzaLevelForStep = (step: number): number => PIZZA_LEVEL_BASE + clampPizzaStep(step);

/** XP to climb from this Pizza-local level to the next, using the early-game XP curve. */
export const pizzaStepXpNeeded = (cfg: GameConfig, step: number): number => xpForLevel(cfg, pizzaLevelForStep(step));

export function pizzaRampFor(p: PizzaConfig, step: number): TacoRamp {
  const s = clampPizzaStep(step);
  return p.ramp.find((r) => r.step === s) ?? p.ramp[p.ramp.length - 1];
}

/** Display only: the Lv list shown on the restaurant unlock screen. It never unlocks anything. */
export function levelMilestones(p: PizzaConfig): { lv: number; text: string }[] {
  return p.levelProgression.milestones;
}

export interface PizzaMilestone {
  step: number;
  /** About which global Lv a player reaches this menu step, if they play only the Pizza Place from the Lv it unlocks at. */
  lv: number;
  dishes: string[];
}

/**
 * Display only, and worked out from the real XP curve so it cannot drift: the same XP fills the Pizza menu bar AND the global Lv bar, so the menu
 * is finished around Lv 35, not Lv 49. Nothing here unlocks anything; recipes unlock by menu step only.
 */
export function pizzaMilestones(_cfg: GameConfig, p: PizzaConfig): PizzaMilestone[] {
  return Array.from({ length: MAX_PIZZA_STEP }, (_, i) => {
    const step = i + 1;
    return { step, lv: step, dishes: p.dishes.filter((d) => d.unlockStep === step).map((d) => d.name) };
  });
}
