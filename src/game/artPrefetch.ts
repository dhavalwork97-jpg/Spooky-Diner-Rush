/** Which restaurants' art is worth fetching in the background (pure, so it can be tested without Phaser). */
export interface PrefetchCandidate {
  id: string;
  unlockLevel: number;
}

/** How many levels before a restaurant opens its art starts to download. */
export const PREFETCH_LEAD_LEVELS = 2;

/** Registry flag set once a restaurant's art is fully in memory, so switching to it needs no loading screen. */
export const artReadyKey = (id: string): string => `art_ready_${id}`;

/**
 * Restaurants to download now: not the one being played, not already loaded, and close enough to opening
 * that the player will probably switch to it soon (a Lv 1 player does not download a Lv 30 kitchen).
 */
export function restaurantsToPrefetch(candidates: readonly PrefetchCandidate[], currentId: string, level: number, isReady: (id: string) => boolean): string[] {
  return candidates.filter((c) => c.id !== currentId && level >= c.unlockLevel - PREFETCH_LEAD_LEVELS && !isReady(c.id)).map((c) => c.id);
}
