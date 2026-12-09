import { CrazyGames } from './crazygames';
import { GameDistribution } from './gamedistribution';

/** What every browser portal adapter provides. The scenes and the shared ad-break controller only ever talk to this. */
export interface PlatformSdk {
  init(ms?: number): Promise<void>;
  platformMuted(): boolean;
  watchPlatformMute(cb: (muted: boolean) => void): void;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  canShowAd(now?: number): boolean;
  midgameAd(onStart: () => void, now?: number): Promise<boolean>;
  canShowRewarded(): boolean;
  rewardedAd(onStart: () => void, now?: number): Promise<boolean>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): boolean;
}

/**
 * The portal SDK of THIS build. `npm run build:gamedistribution` (`--mode gamedistribution`) uses GameDistribution; every other
 * build (browser, CrazyGames, tests) uses CrazyGames. The mode is a literal so Vite removes the other adapter from the bundle:
 * each build ships exactly one portal SDK wrapper and never mentions the other.
 */
export const Platform: PlatformSdk = import.meta.env.MODE === 'gamedistribution' ? GameDistribution : CrazyGames;
