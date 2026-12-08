import { xpForLevel, type GameConfig } from './config';

// Taco Truck and Pizza Place have separate restaurant-local progression bars. Their local level now uses the early-game XP curve,
// so a newly purchased restaurant does not inherit late-game XP requirements. Pizza's implementation/data are not changed here.
// Only the local menu bar changes: global Lv, coins, XP earned per order and the Diner are untouched.

/** Fraction of the normal cost for menu step 1, 2, 3 ... Steps beyond the list cost the full amount. */
export const EARLY_STEP_XP_SCALE: readonly number[] = [0.3, 0.5, 0.7, 0.85, 1];

/** XP to climb from a restaurant-local level. `level` is the local level (1-10), not the player's global Lv. */
export function menuStepXp(cfg: GameConfig, step: number, level: number): number {
  const scale = EARLY_STEP_XP_SCALE[step - 1] ?? 1;
  return Math.max(1, Math.round(xpForLevel(cfg, level) * scale));
}
