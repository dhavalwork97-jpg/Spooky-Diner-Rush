import { CrazyGames } from '../sdk/crazygames';
import type { AdSdk } from '../systems/SceneLifecycle';
import type { AdService, BannerService } from './types';

/**
 * The one door the game uses for ads (`ads.midgameAd`, `ads.rewardedAd`, `ads.canShowRewarded`) and for the title-screen banner (`banner`).
 *  - Browser and CrazyGames builds: the existing CrazyGames wrapper (`src/sdk/crazygames.ts`). No banner.
 *  - Android store build (`--mode android-play`): Google AdMob (`src/ads/admobAds.ts`). No banner.
 *  - Android direct build (`--mode android-direct`): Unity LevelPlay (`src/ads/levelplayAds.ts`), with the title-screen banner.
 * Every build talks to exactly one network, and never CrazyGames inside the Android app. Each provider is loaded by a dynamic import behind the
 * literal `import.meta.env.MODE` check, so Vite removes the other providers (and their plugins) from the bundle.
 */

/** Nothing to show (the Android app before its network is ready, without ids, or if it failed to start). The game simply goes on without an ad. */
const noAds: AdService = {
  canShowAd: () => false,
  midgameAd: () => Promise.resolve(false),
  canShowRewarded: () => false,
  rewardedAd: () => Promise.resolve(false),
};

const noBanner: BannerService = { show: () => undefined, hide: () => undefined };

let impl: AdService = import.meta.env.MODE === 'android-play' || import.meta.env.MODE === 'android-direct' ? noAds : CrazyGames;
let bannerImpl: BannerService = noBanner;
/** The title screen can ask for the banner before LevelPlay has started; the request is replayed once it has. */
let bannerWanted = false;

export const ads: AdService = {
  canShowAd: (now) => impl.canShowAd(now),
  midgameAd: (onStart, now) => impl.midgameAd(onStart, now),
  canShowRewarded: () => impl.canShowRewarded(),
  rewardedAd: (onStart, now) => impl.rewardedAd(onStart, now),
};

/**
 * What the shared ad-break controller (`AdBreakController` in src/systems/SceneLifecycle.ts, used by the diner, Taco Truck and Pizza Place)
 * talks to: THIS build's ad network (CrazyGames, AdMob or LevelPlay, through `ads` above) for the ads, and the CrazyGames gameplay signals,
 * which do nothing outside the browser (the Android app never loads the CrazyGames SDK).
 * The controller grants nothing itself: the rewarded Reopen (100 reputation) is applied only after `rewardedAd` resolved true.
 */
export const adSdk: AdSdk = {
  midgameAd: (onStart) => ads.midgameAd(onStart),
  rewardedAd: (onStart) => ads.rewardedAd(onStart),
  gameplayStart: () => CrazyGames.gameplayStart(),
  gameplayStop: () => CrazyGames.gameplayStop(),
};

export const banner: BannerService = {
  show: () => {
    bannerWanted = true;
    bannerImpl.show();
  },
  hide: () => {
    bannerWanted = false;
    bannerImpl.hide();
  },
};

/**
 * Starts the ad network for this build. Call once after the game has started; it never blocks the game and never throws.
 * The two `if` lines use the literal mode so each provider exists only in its own build.
 */
export async function initAds(): Promise<void> {
  if (import.meta.env.MODE === 'android-play') {
    try {
      const m = await import('./admobAds');
      await m.initAdMob();
      impl = m.admobAds;
    } catch {
      impl = noAds;
    }
  }
  if (import.meta.env.MODE === 'android-direct') {
    try {
      const m = await import('./levelplayAds');
      if (await m.initLevelPlay()) {
        impl = m.levelplayAds;
        bannerImpl = m.levelplayBanner;
        if (bannerWanted) bannerImpl.show();
      } else {
        impl = noAds; // ids not configured: no ads
      }
    } catch {
      impl = noAds;
    }
  }
}
