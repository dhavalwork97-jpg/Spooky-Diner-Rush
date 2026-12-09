/**
 * Which build this is. `npm run build` is the normal build; `npm run build:crazygames` passes `--mode crazygames`.
 * Platform differences that are about the BUILD (not about what the browser reports at run time) live here.
 */
export const IS_CRAZYGAMES_BUILD: boolean = import.meta.env.MODE === 'crazygames';

/** `npm run build:gamedistribution` passes `--mode gamedistribution`: a browser build for the GameDistribution portal. */
export const IS_GAMEDISTRIBUTION_BUILD: boolean = import.meta.env.MODE === 'gamedistribution';

/**
 * Ads are off for the CrazyGames basic launch (no ads are served then). Turn them on for the full launch by building
 * with `VITE_ENABLE_ADS=true`. Tests (mode "test") keep them on so the ad logic stays covered.
 */
export const ADS_ENABLED: boolean = import.meta.env.VITE_ENABLE_ADS === 'true' || import.meta.env.MODE === 'test';
