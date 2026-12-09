/**
 * Ad timing shared by every browser portal adapter (CrazyGames, GameDistribution). One place, so the spacing between
 * mid-game ads can never drift from one portal to the next. Reward values do NOT live here (see KitchenState.reopen).
 */

/** Our own spacing between mid-game ads; each portal's SDK enforces its own limits on top of this. */
export const AD_GAP_MS = 180_000;
/** An ad that never reports back must not freeze the game. */
export const AD_TIMEOUT_MS = 90_000;
/** If no ad has started this long after the request, stop waiting for it. */
export const AD_START_TIMEOUT_MS = 8_000;
