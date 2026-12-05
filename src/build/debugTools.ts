import { IS_CRAZYGAMES_BUILD } from './target';

/**
 * Developer tools (?debug, ?test, ?zones, ?storm ... URL flags, and the window.__chefRush / __chefRushAnalytics helpers)
 * exist in every build except the CrazyGames one, so players on the platform cannot reach them.
 */
export const DEBUG_TOOLS_ENABLED: boolean = !IS_CRAZYGAMES_BUILD;

/** The page's query string, or an empty one in the CrazyGames build so no debug or test flag can do anything there. */
export function pageQuery(): URLSearchParams {
  return new URLSearchParams(DEBUG_TOOLS_ENABLED && typeof location !== 'undefined' ? location.search : '');
}
