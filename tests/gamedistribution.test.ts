import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameDistribution, handleGdEvent, REWARD_GRACE_MS } from '../src/sdk/gamedistribution';
import { Platform } from '../src/sdk/platform';
import { CrazyGames } from '../src/sdk/crazygames';
import { AD_GAP_MS } from '../src/sdk/adTiming';
import { IS_GAMEDISTRIBUTION_BUILD } from '../src/build/target';

const g = globalThis as unknown as { gdsdk?: unknown; __gdHandler?: unknown; __gdQueue?: unknown; window?: unknown };
if (!g.window) g.window = globalThis;
const ev = (name: string): void => handleGdEvent({ name });

describe('platform selection', () => {
  it('the normal (test) build uses the CrazyGames adapter and is not a GameDistribution build', () => {
    expect(IS_GAMEDISTRIBUTION_BUILD).toBe(false);
    expect(Platform).toBe(CrazyGames);
  });
  it('both portals share one ad spacing (180 s)', () => {
    expect(AD_GAP_MS).toBe(180_000);
  });
});

describe('GameDistribution adapter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    GameDistribution._reset();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete g.gdsdk;
    delete g.__gdHandler;
    delete g.__gdQueue;
  });

  it('is inert and never throws without the SDK', async () => {
    await expect(GameDistribution.init()).resolves.toBeUndefined();
    expect(GameDistribution.canShowAd()).toBe(false);
    expect(await GameDistribution.midgameAd(() => undefined)).toBe(false);
    expect(await GameDistribution.rewardedAd(() => undefined)).toBe(false);
    expect(GameDistribution.platformMuted()).toBe(false);
  });

  it('init installs the event handler and replays events that arrived early', async () => {
    g.__gdQueue = [{ name: 'SDK_READY' }];
    g.gdsdk = { showAd: () => Promise.resolve() };
    await GameDistribution.init();
    expect(g.__gdHandler).toBe(handleGdEvent);
    expect(GameDistribution.canShowRewarded()).toBe(true);
  });

  it('ignores SDK pause events it did not ask for', () => {
    expect(() => ev('SDK_GAME_PAUSE')).not.toThrow();
  });

  it('rewarded: true only after SDK_REWARDED_WATCH_COMPLETE, and the game is paused first', async () => {
    ev('SDK_READY');
    const calls: string[] = [];
    g.gdsdk = {
      showAd: (t?: string) => {
        calls.push(String(t));
        ev('SDK_GAME_PAUSE');
        ev('SDK_REWARDED_WATCH_COMPLETE');
        return Promise.resolve();
      },
    };
    const onStart = vi.fn();
    const p = GameDistribution.rewardedAd(onStart, 1000);
    await vi.advanceTimersByTimeAsync(10);
    expect(await p).toBe(true);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['rewarded']);
  });

  it('rewarded: a skipped or failed ad never rewards', async () => {
    ev('SDK_READY');
    g.gdsdk = { showAd: () => { ev('SDK_GAME_PAUSE'); return Promise.resolve(); } };
    const p = GameDistribution.rewardedAd(() => undefined, 1000);
    await vi.advanceTimersByTimeAsync(REWARD_GRACE_MS + 50);
    expect(await p).toBe(false);

    GameDistribution._reset();
    ev('SDK_READY');
    g.gdsdk = { showAd: () => { ev('SDK_GAME_PAUSE'); ev('SDK_REWARDED_WATCH_COMPLETE'); return Promise.reject(new Error('x')); } };
    const q = GameDistribution.rewardedAd(() => undefined, 1000);
    await vi.advanceTimersByTimeAsync(10);
    expect(await q).toBe(false);
  });

  it('rewarded: no ad started soon after the request gives up instead of hanging', async () => {
    ev('SDK_READY');
    g.gdsdk = { showAd: () => new Promise(() => undefined) };
    const p = GameDistribution.rewardedAd(() => undefined, 1000);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(await p).toBe(false);
  });

  it('mid-game ads respect the 180 s spacing', async () => {
    ev('SDK_READY');
    g.gdsdk = { showAd: () => { ev('SDK_GAME_PAUSE'); return Promise.resolve(); } };
    // ADS_ENABLED is on in tests
    const t0 = 1_000_000;
    const p = GameDistribution.midgameAd(() => undefined, t0);
    await vi.advanceTimersByTimeAsync(10);
    expect(await p).toBe(true);
    expect(GameDistribution.canShowAd(t0 + AD_GAP_MS - 1)).toBe(false);
    expect(GameDistribution.canShowAd(t0 + AD_GAP_MS)).toBe(true);
  });

  it('only one ad at a time', async () => {
    ev('SDK_READY');
    g.gdsdk = { showAd: () => new Promise(() => undefined) };
    void GameDistribution.rewardedAd(() => undefined, 1000);
    expect(await GameDistribution.rewardedAd(() => undefined, 1000)).toBe(false);
  });
});
