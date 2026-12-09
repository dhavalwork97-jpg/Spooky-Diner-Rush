// Safe wrapper around the GameDistribution HTML5 SDK (https://github.com/GameDistribution/GD-HTML5/wiki).
// Same surface as the other browser portal adapter, so the scenes only ever talk to `Platform` (src/sdk/platform.ts).
// Every call is a no-op when the SDK is absent, so the game also runs locally and in tests.
// This file knows nothing about any other portal's SDK: they are never mixed in one build.

import { ADS_ENABLED } from '../build/target';
import { AD_GAP_MS, AD_START_TIMEOUT_MS, AD_TIMEOUT_MS } from './adTiming';

/** What the SDK passes to `GD_OPTIONS.onEvent`. */
export interface GDEvent {
  name?: string;
}
interface GDSdk {
  showAd?: (type?: 'rewarded') => Promise<unknown>;
}
interface GDWindow {
  gdsdk?: GDSdk;
  /** Set by `init()`; the inline `GD_OPTIONS.onEvent` in index.html forwards every SDK event here (or queues it until then). */
  __gdHandler?: (e: GDEvent) => void;
  __gdQueue?: GDEvent[];
}
const w = (): GDWindow => globalThis as unknown as GDWindow;
const sdk = (): GDSdk | undefined => w().gdsdk;

/** After the ad promise settles, how long to wait for SDK_REWARDED_WATCH_COMPLETE (the SDK may report the two in either order). */
export const REWARD_GRACE_MS = 1500;

interface Session {
  kind: 'midgame' | 'rewarded';
  onStart: () => void;
  started: boolean;
  /** SDK_REWARDED_WATCH_COMPLETE arrived: the player really watched the whole ad. */
  rewarded: boolean;
}
let session: Session | null = null;
let ready = false;
let lastAdAt = -Infinity;

/**
 * One SDK event. Exported for tests. SDK_GAME_PAUSE means "pause AND mute": it runs the `onStart` of the ad we asked for.
 * Events that arrive when we asked for nothing are ignored, so the SDK can never freeze the game on its own.
 */
export function handleGdEvent(e: GDEvent | undefined): void {
  switch (e?.name) {
    case 'SDK_READY':
      ready = true;
      break;
    case 'SDK_ERROR':
      ready = false;
      break;
    case 'SDK_GAME_PAUSE': {
      const s = session;
      if (s && !s.started) {
        s.started = true;
        try {
          s.onStart();
        } catch {
          /* ignore */
        }
      }
      break;
    }
    case 'SDK_REWARDED_WATCH_COMPLETE':
      if (session?.kind === 'rewarded') session.rewarded = true;
      break;
    default:
      break; // SDK_GAME_START: the ad-break controller resumes the game when the ad promise settles
  }
}

function run(kind: Session['kind'], onStart: () => void, now: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (session) {
      resolve(false); // one ad at a time
      return;
    }
    const s: Session = { kind, onStart, started: false, rewarded: false };
    session = s;
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      window.clearTimeout(startTimer);
      if (session === s) session = null;
      if (kind === 'rewarded' && s.rewarded) lastAdAt = now; // a rewarded ad just ran: hold back the next mid-game ad
      resolve(kind === 'rewarded' ? s.rewarded : s.started);
    };
    const timer = window.setTimeout(finish, AD_TIMEOUT_MS);
    // No ad began soon after the request (no fill, blocked, wrong domain): give up so nothing waits 90 s.
    const startTimer = window.setTimeout(() => {
      if (!s.started) finish();
    }, AD_START_TIMEOUT_MS);
    try {
      const p = kind === 'rewarded' ? sdk()?.showAd?.('rewarded') : sdk()?.showAd?.();
      void Promise.resolve(p).then(
        () => {
          if (kind === 'rewarded' && s.started && !s.rewarded) window.setTimeout(finish, REWARD_GRACE_MS);
          else finish();
        },
        () => {
          s.rewarded = false; // an error: never reward here
          finish();
        },
      );
    } catch {
      s.rewarded = false;
      finish();
    }
  });
}

export const GameDistribution = {
  /** Starts listening to SDK events (the SDK itself is loaded by the script in index.html). Never throws, never waits for the SDK. */
  async init(): Promise<void> {
    try {
      const win = w();
      win.__gdHandler = handleGdEvent;
      const queued = win.__gdQueue ?? [];
      win.__gdQueue = [];
      for (const e of queued) handleGdEvent(e);
    } catch {
      /* play without the SDK */
    }
  },
  /** GameDistribution has no platform mute setting: sound is muted only while one of our ads plays (SDK_GAME_PAUSE). */
  platformMuted(): boolean {
    return false;
  },
  watchPlatformMute(cb: (muted: boolean) => void): void {
    cb(false);
  },
  /** GameDistribution has no loading or gameplay signals. */
  loadingStart(): void {},
  loadingStop(): void {},
  gameplayStart(): void {},
  gameplayStop(): void {},
  /** True when a mid-game ad may be requested now (SDK ready and our spacing over). The SDK applies its own interval on top. */
  canShowAd(now = Date.now()): boolean {
    return ADS_ENABLED && ready && typeof sdk()?.showAd === 'function' && now - lastAdAt >= AD_GAP_MS;
  },
  /** Mid-game ad at a natural break. Resolves true when an ad was shown, false otherwise. Never rejects. */
  midgameAd(onStart: () => void, now = Date.now()): Promise<boolean> {
    if (!GameDistribution.canShowAd(now)) return Promise.resolve(false);
    lastAdAt = now;
    return run('midgame', onStart, now);
  },
  /** True when a rewarded ad can be offered (player-initiated, so no spacing applies). */
  canShowRewarded(): boolean {
    return ADS_ENABLED && ready && typeof sdk()?.showAd === 'function';
  },
  /** Rewarded ad. Resolves true ONLY after SDK_REWARDED_WATCH_COMPLETE and without an error (grant the reward then). Never rejects. */
  rewardedAd(onStart: () => void, now = Date.now()): Promise<boolean> {
    if (!GameDistribution.canShowRewarded()) return Promise.resolve(false);
    return run('rewarded', onStart, now);
  },
  /** GameDistribution has no save-data API: the game keeps using localStorage. */
  getItem(): string | null {
    return null;
  },
  setItem(): boolean {
    return false;
  },
  /** Test hook: forget every flag. */
  _reset(): void {
    session = null;
    ready = false;
    lastAdAt = -Infinity;
  },
};
