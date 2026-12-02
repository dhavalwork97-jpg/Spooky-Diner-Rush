import { type GameConfig } from '../config';
import { menuStepXp } from '../menuPace';
import type { TacoConfig, TacoRamp } from './tacoConfig';

// Taco Truck's restaurant-local level: it controls its recipe menu and customer pacing.
// It starts at Lv 1 even when bought late; player Lv, XP and coins remain shared and untouched.

/** Last menu step: every dish is on the menu. */
export const MAX_MENU_STEP = 10;

/** Compatibility constant: Taco's local level now equals its menu step (1 maps to 1). */
export const MENU_LEVEL_BASE = 0;
/** Offset used only to migrate old saves that stored Taco progress against global Lv 15+. */
const LEGACY_MENU_LEVEL_BASE = 14;

/** Taco's customer table is based on its own restaurant-local level, never the player's global Lv. */
export const levelForStep = (step: number): number => MENU_LEVEL_BASE + clampStep(step);

export function clampStep(step: number): number {
  if (!Number.isFinite(step)) return 1;
  return Math.max(1, Math.min(MAX_MENU_STEP, Math.floor(step)));
}

/** Migration for old saves that had no Taco-local level: preserve the menu unlocked by global Lv 15-24. */
export function stepFromLevel(level: number): number {
  return clampStep(level - LEGACY_MENU_LEVEL_BASE);
}

/** XP to climb from this local level to the next, using the early-game XP curve and gentle first steps (see menuPace.ts). */
export function stepXpNeeded(cfg: GameConfig, step: number): number {
  return menuStepXp(cfg, clampStep(step), levelForStep(step));
}

export function rampFor(taco: TacoConfig, step: number): TacoRamp {
  const s = clampStep(step);
  return taco.ramp.find((r) => r.step === s) ?? taco.ramp[taco.ramp.length - 1];
}
