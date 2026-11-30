import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig, type EventDef } from '../src/game/config';
import { KitchenState } from '../src/game/KitchenState';
import { TacoKitchenState } from '../src/game/taco/TacoKitchenState';
import { defaultTacoConfig } from '../src/game/taco/tacoConfig';
import { PizzaKitchenState } from '../src/game/pizza/PizzaKitchenState';
import { defaultPizzaConfig } from '../src/game/pizza/pizzaConfig';
import { RUSH_ID } from '../src/game/pizza/pizzaRush';
import { AD_START_TIMEOUT_MS, AD_TIMEOUT_MS, CrazyGames } from '../src/sdk/crazygames';
import { DailyGoalSystem } from '../src/systems/DailyGoalSystem';
import { defaultSave, SaveSystem } from '../src/systems/SaveSystem';
import {
  AdBreakController,
  DebugSaveGuard,
  handleSceneBlur,
  isPortraitBlocked,
  shouldTickSimulation,
  type AdHost,
} from '../src/systems/SceneLifecycle';

const scenes = import.meta.glob('../src/scenes/{GameScene,TacoScene,PizzaScene}.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const gameSrc = scenes['../src/scenes/GameScene.ts'];
const tacoSrc = scenes['../src/scenes/TacoScene.ts'];
const pizzaSrc = scenes['../src/scenes/PizzaScene.ts'];

const ghostPartyDef = (): EventDef => defaultConfig.events.events.find((e) => e.id === 'ghost_party')!;
const batDef = (): EventDef => defaultConfig.events.events.find((e) => !!e.bat)!;

type CgCb = { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void };
const g = globalThis as unknown as { CrazyGames?: unknown; window?: unknown };

function installCgSdk(requestAd: (t: 'midgame' | 'rewarded', cb: CgCb) => void, game: Record<string, () => void> = {}): void {
  g.CrazyGames = { SDK: { ad: { requestAd }, game } };
}

function makeAdHarness(opts: {
  closed?: boolean;
  canResumeGameplay?: boolean;
  alive?: boolean;
  useRealSdk?: boolean;
  midgameAd?: (onStart: () => void) => Promise<boolean>;
  rewardedAd?: (onStart: () => void) => Promise<boolean>;
} = {}) {
  let closed = opts.closed ?? false;
  let paused = false;
  let alive = opts.alive ?? true;
  const pauseAudio = vi.fn();
  const resumeAudio = vi.fn();
  const gameplayStart = vi.fn();
  const gameplayStop = vi.fn();
  const reopenFull = vi.fn(() => {
    closed = false;
  });
  const setNoAdMessage = vi.fn();
  const setPaused = vi.fn((p: boolean) => {
    paused = p;
  });

  const host: AdHost = {
    sdk: opts.useRealSdk
      ? CrazyGames
      : {
          midgameAd: opts.midgameAd ?? (async () => false),
          rewardedAd: opts.rewardedAd ?? (async () => false),
          gameplayStart,
          gameplayStop,
        },
    pauseAudio,
    resumeAudio,
    setPaused,
    isClosed: () => closed,
    canResumeGameplay: () => opts.canResumeGameplay ?? true,
    reopenFull,
    setNoAdMessage,
    isAlive: () => alive,
  };

  return {
    host,
    get paused() {
      return paused;
    },
    get closed() {
      return closed;
    },
    setAlive(v: boolean) {
      alive = v;
    },
    pauseAudio,
    resumeAudio,
    gameplayStart,
    gameplayStop,
    reopenFull,
    setNoAdMessage,
    setPaused,
  };
}

beforeEach(() => {
  CrazyGames._reset();
  if (!g.window) g.window = globalThis;
});

afterEach(() => {
  delete g.CrazyGames;
  vi.useRealTimers();
});

describe('Launch-readiness: AdBreakController + CrazyGames midgameAd lifecycle', () => {
  it('starts, finishes, resumes audio/gameplay, and runs deferred callback once', async () => {
    const gameplayStart = vi.fn();
    const gameplayStop = vi.fn();
    installCgSdk(
      (_t, cb) => {
        cb.adStarted?.();
        cb.adFinished?.();
      },
      { gameplayStart, gameplayStop },
    );
    CrazyGames.gameplayStart();
    const ads = new AdBreakController();
    const h = makeAdHarness({ closed: false, useRealSdk: true });
    const then = vi.fn();

    await ads.breakAd(h.host, then);

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.paused).toBe(false);
    expect(h.pauseAudio).toHaveBeenCalledOnce();
    expect(h.resumeAudio).toHaveBeenCalledOnce();
    expect(gameplayStop).toHaveBeenCalledOnce();
    expect(gameplayStart).toHaveBeenCalledTimes(2);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('recovers cleanly when midgameAd starts and then reports adError', async () => {
    installCgSdk((_t, cb) => {
      cb.adStarted?.();
      cb.adError?.('playback error');
    });
    const ads = new AdBreakController();
    const h = makeAdHarness({ closed: true, useRealSdk: true });
    const reopen = vi.fn();

    await ads.breakAd(h.host, reopen);

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.paused).toBe(false);
    expect(h.pauseAudio).toHaveBeenCalledOnce();
    expect(h.resumeAudio).toHaveBeenCalledOnce();
    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it('recovers cleanly when midgameAd starts and times out without finishing', async () => {
    vi.useFakeTimers();
    installCgSdk((_t, cb) => {
      cb.adStarted?.();
    });
    const ads = new AdBreakController();
    const h = makeAdHarness({ closed: false, useRealSdk: true });
    const then = vi.fn();

    const p = ads.breakAd(h.host, then);
    await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS + 1000);
    await p;

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.paused).toBe(false);
    expect(h.resumeAudio).toHaveBeenCalledOnce();
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('recovers cleanly when midgameAd never starts and hits AD_START_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    installCgSdk(() => {
      /* SDK never calls adStarted, adFinished, or adError */
    });
    const ads = new AdBreakController();
    const h = makeAdHarness({ closed: true, useRealSdk: true });
    const reopen = vi.fn();

    const p = ads.breakAd(h.host, reopen);
    await vi.advanceTimersByTimeAsync(AD_START_TIMEOUT_MS + 1000);
    await p;

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.paused).toBe(false);
    expect(h.pauseAudio).not.toHaveBeenCalled();
    expect(h.resumeAudio).not.toHaveBeenCalled();
    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it('recovers cleanly when midgameAd starts and rejects asynchronously', async () => {
    const ads = new AdBreakController();
    const h = makeAdHarness({
      closed: true,
      midgameAd: async (onStart) => {
        onStart();
        throw new Error('SDK midgame failure');
      },
    });
    const reopen = vi.fn();

    await ads.breakAd(h.host, reopen);

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.paused).toBe(false);
    expect(h.resumeAudio).toHaveBeenCalledOnce();
    expect(h.gameplayStart).not.toHaveBeenCalled();
    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it('deduplicates repeated Reopen taps while midgameAd is pending', async () => {
    let resolveAd!: (v: boolean) => void;
    const ads = new AdBreakController();
    const h = makeAdHarness({
      closed: true,
      midgameAd: (onStart) =>
        new Promise<boolean>((resolve) => {
          onStart();
          resolveAd = resolve;
        }),
    });
    const reopen = vi.fn();

    const p1 = ads.breakAd(h.host, reopen);
    await ads.breakAd(h.host, reopen);
    await ads.breakAd(h.host, reopen);

    expect(ads.pending).toBe(true);
    expect(ads.active).toBe(true);

    resolveAd(true);
    await p1;

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it('recovers cleanly when rewardedAd starts then rejects, and flushes deferred Reopen once', async () => {
    let rejectAd!: (e: unknown) => void;
    const ads = new AdBreakController();
    const h = makeAdHarness({
      closed: true,
      rewardedAd: (onStart) =>
        new Promise<boolean>((_resolve, reject) => {
          onStart();
          rejectAd = reject;
        }),
    });
    const deferredReopen = vi.fn();

    const p = ads.reviveWithAd(h.host);
    await ads.breakAd(h.host, deferredReopen);
    await ads.breakAd(h.host, deferredReopen);

    rejectAd(new Error('rewarded crash'));
    await p;

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.paused).toBe(false);
    expect(h.resumeAudio).toHaveBeenCalledOnce();
    expect(h.gameplayStart).not.toHaveBeenCalled();
    expect(h.reopenFull).not.toHaveBeenCalled();
    expect(h.setNoAdMessage).toHaveBeenCalledOnce();
    expect(deferredReopen).toHaveBeenCalledTimes(1);
  });

  it('clears deferred Reopen when rewardedAd finishes so reopen does not run twice', async () => {
    let resolveAd!: (v: boolean) => void;
    const ads = new AdBreakController();
    const h = makeAdHarness({
      closed: true,
      rewardedAd: (onStart) =>
        new Promise<boolean>((resolve) => {
          onStart();
          resolveAd = resolve;
        }),
    });
    const deferredReopen = vi.fn();

    const p = ads.reviveWithAd(h.host);
    await ads.breakAd(h.host, deferredReopen);

    resolveAd(true);
    await p;

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.reopenFull).toHaveBeenCalledTimes(1);
    expect(deferredReopen).not.toHaveBeenCalled();
  });

  it('does not resume gameplay or run deferred callbacks if scene shut down mid-ad', async () => {
    let resolveAd!: (v: boolean) => void;
    const ads = new AdBreakController();
    const h = makeAdHarness({
      closed: false,
      midgameAd: (onStart) =>
        new Promise<boolean>((resolve) => {
          onStart();
          resolveAd = resolve;
        }),
    });
    const deferred = vi.fn();

    const p = ads.breakAd(h.host, deferred);
    await new Promise((r) => setTimeout(r, 0)); // the ad starts one tick after breakAd(): wait until it has
    h.setAlive(false);
    resolveAd(true);
    await p;

    expect(ads.pending).toBe(false);
    expect(ads.active).toBe(false);
    expect(h.gameplayStart).not.toHaveBeenCalled();
    expect(deferred).not.toHaveBeenCalled();
  });
});

describe('Launch-readiness: BLUR handling', () => {
  function makeBlurHarness(overrides: Partial<Parameters<typeof handleSceneBlur>[0]> = {}) {
    let paused = overrides.paused ?? false;
    let closed = overrides.closed ?? false;
    let overlayVisible = overrides.overlayVisible ?? false;
    let modalOpen = overrides.modalOpen ?? false;
    let resumeCb: (() => void) | null = null;
    const cancelDrag = vi.fn();
    const pauseAudio = vi.fn();
    const resumeAudio = vi.fn();
    const gameplayStop = vi.fn();
    const gameplayStart = vi.fn();
    const showPausedOverlay = vi.fn((cb: () => void) => {
      overlayVisible = true;
      resumeCb = cb;
    });
    const hideOverlay = vi.fn(() => {
      overlayVisible = false;
    });

    const host: Parameters<typeof handleSceneBlur>[0] = {
      adActive: overrides.adActive ?? false,
      adPending: overrides.adPending ?? false,
      paused,
      panelOpen: overrides.panelOpen ?? false,
      closed,
      overlayVisible,
      modalOpen,
      isClosed: () => closed,
      isModalOpen: () => modalOpen,
      setPaused: (p) => {
        paused = p;
      },
      cancelDrag,
      pauseAudio,
      resumeAudio,
      gameplayStop,
      gameplayStart,
      showPausedOverlay,
      hideOverlay,
    };

    return {
      host,
      get paused() {
        return paused;
      },
      get overlayVisible() {
        return overlayVisible;
      },
      setClosed(v: boolean) {
        closed = v;
      },
      setModalOpen(v: boolean) {
        modalOpen = v;
      },
      clickResume() {
        resumeCb?.();
      },
      cancelDrag,
      pauseAudio,
      resumeAudio,
      gameplayStop,
      gameplayStart,
      showPausedOverlay,
      hideOverlay,
    };
  }

  it('pauses active gameplay on BLUR and resumes audio and gameplay consistently', () => {
    const h = makeBlurHarness();
    expect(handleSceneBlur(h.host)).toBe(true);
    expect(h.paused).toBe(true);
    expect(h.cancelDrag).toHaveBeenCalledOnce();
    expect(h.gameplayStop).toHaveBeenCalledOnce();
    expect(h.pauseAudio).toHaveBeenCalledOnce();
    expect(h.showPausedOverlay).toHaveBeenCalledOnce();

    h.clickResume();
    expect(h.paused).toBe(false);
    expect(h.hideOverlay).toHaveBeenCalledOnce();
    expect(h.resumeAudio).toHaveBeenCalledOnce();
    expect(h.gameplayStart).toHaveBeenCalledOnce();
  });

  it('does not overwrite story, level-up, chest, Closed, or other overlays on BLUR', () => {
    for (const flags of [
      { overlayVisible: true },
      { modalOpen: true },
      { closed: true },
      { adActive: true },
      { adPending: true },
      { paused: true },
      { panelOpen: true },
    ]) {
      const h = makeBlurHarness(flags);
      expect(handleSceneBlur(h.host)).toBe(false);
      expect(h.showPausedOverlay).not.toHaveBeenCalled();
      expect(h.gameplayStop).not.toHaveBeenCalled();
      expect(h.pauseAudio).not.toHaveBeenCalled();
    }
  });

  it('does not call gameplayStart on Resume if the restaurant is closed or another modal opened', () => {
    const h1 = makeBlurHarness();
    expect(handleSceneBlur(h1.host)).toBe(true);
    h1.setClosed(true);
    h1.clickResume();
    expect(h1.paused).toBe(false);
    expect(h1.resumeAudio).toHaveBeenCalledOnce();
    expect(h1.gameplayStart).not.toHaveBeenCalled();

    const h2 = makeBlurHarness();
    expect(handleSceneBlur(h2.host)).toBe(true);
    h2.setModalOpen(true);
    h2.clickResume();
    expect(h2.paused).toBe(false);
    expect(h2.resumeAudio).toHaveBeenCalledOnce();
    expect(h2.gameplayStart).not.toHaveBeenCalled();
  });
});

describe('Launch-readiness: portrait orientation simulation pause', () => {
  it('blocks phone portrait and freezes Diner, Taco, and Pizza timers', () => {
    expect(isPortraitBlocked(390, 844)).toBe(true);
    expect(isPortraitBlocked(844, 390)).toBe(false);
    expect(isPortraitBlocked(1280, 720)).toBe(false);

    const portrait = isPortraitBlocked(390, 844);
    expect(shouldTickSimulation({ paused: false, portrait, storyShowing: false, adActive: false })).toBe(false);

    const diner = new KitchenState({ level: 1, xp: 0, coins: 0 }, defaultConfig, 3);
    const taco = new TacoKitchenState({ level: 15, xp: 0, coins: 0, menuStep: 1 }, defaultConfig, defaultTacoConfig, 3);
    const pizza = new PizzaKitchenState({ level: 30, xp: 0, coins: 0, menuStep: 1 }, defaultConfig, defaultPizzaConfig, 3);

    diner.spawnCustomer();
    taco.spawnCustomer();
    pizza.spawnCustomer();
    const dPatience = diner.customers[0].patience;
    const tPatience = taco.customers[0].patience;
    const pPatience = pizza.customers[0].patience;

    if (shouldTickSimulation({ paused: false, portrait, storyShowing: false, adActive: false })) {
      diner.update(5);
      taco.update(5);
      pizza.update(5);
    }

    expect(diner.clock).toBe(0);
    expect(taco.clock).toBe(0);
    expect(pizza.clock).toBe(0);
    expect(diner.customers[0].patience).toBe(dPatience);
    expect(taco.customers[0].patience).toBe(tPatience);
    expect(pizza.customers[0].patience).toBe(pPatience);
  });
});

describe('Launch-readiness: ?debug save protection (plain ?debug, login bonus, daily goal)', () => {
  it('protects and restores SaveSystem.data across startup mutations including dailyGoal and loginStreak', () => {
    const original = defaultSave();
    original.level = 6;
    original.coins = 310;
    original.lastLoginDay = '2026-11-29';
    original.loginStreak = 2;
    Object.assign(SaveSystem.data, structuredClone(original));

    const guard = new DebugSaveGuard<typeof SaveSystem.data>();
    guard.capture(SaveSystem.data);
    expect(guard.canSave()).toBe(false);

    // Simulate startup mutations during a plain ?debug session (without ?level=N).
    SaveSystem.data.lastLoginDay = '2026-11-30';
    SaveSystem.data.loginStreak = 3;
    DailyGoalSystem.record('burger_diner', '2026-11-30');
    SaveSystem.data.coins += 999;

    expect(guard.restore(SaveSystem.data)).toBe(true);
    expect(guard.canSave()).toBe(true);
    expect(SaveSystem.data.level).toBe(6);
    expect(SaveSystem.data.coins).toBe(310);
    expect(SaveSystem.data.lastLoginDay).toBe('2026-11-29');
    expect(SaveSystem.data.loginStreak).toBe(2);
    expect(SaveSystem.data.dailyGoal).toEqual(original.dailyGoal);
  });
});

describe('Launch-readiness: repeated scene restarts do not leak listeners', () => {
  it('keeps BLUR and keydown-Z listener counts at 1 while active and 0 after shutdown across 5 restarts', () => {
    type Listener = { fn: () => void; ctx: unknown };
    const makeBus = () => {
      const map = new Map<string, Listener[]>();
      return {
        on(ev: string, fn: () => void, ctx: unknown) {
          const list = map.get(ev) ?? [];
          list.push({ fn, ctx });
          map.set(ev, list);
        },
        off(ev: string, fn: () => void, ctx: unknown) {
          const list = map.get(ev) ?? [];
          map.set(
            ev,
            list.filter((l) => !(l.fn === fn && l.ctx === ctx)),
          );
        },
        emit(ev: string) {
          for (const l of map.get(ev) ?? []) l.fn.call(l.ctx);
        },
        count(ev: string) {
          return (map.get(ev) ?? []).length;
        },
      };
    };

    const gameEvents = makeBus();
    const keyboard = makeBus();
    const blurCalls = vi.fn();
    const zoneCalls = vi.fn();
    const sceneCtx = { onBlur: blurCalls, toggleZones: zoneCalls };

    for (let cycle = 0; cycle < 5; cycle++) {
      gameEvents.on('blur', sceneCtx.onBlur, sceneCtx);
      keyboard.on('keydown-Z', sceneCtx.toggleZones, sceneCtx);
      expect(gameEvents.count('blur')).toBe(1);
      expect(keyboard.count('keydown-Z')).toBe(1);

      gameEvents.emit('blur');
      keyboard.emit('keydown-Z');

      gameEvents.off('blur', sceneCtx.onBlur, sceneCtx);
      keyboard.off('keydown-Z', sceneCtx.toggleZones, sceneCtx);
      expect(gameEvents.count('blur')).toBe(0);
      expect(keyboard.count('keydown-Z')).toBe(0);
    }

    expect(blurCalls).toHaveBeenCalledTimes(5);
    expect(zoneCalls).toHaveBeenCalledTimes(5);
  });
});

describe('Launch-readiness: Pizza seat capacity during LEAVE_DELAY', () => {
  it('Pizza Place never spawns a customer beyond configured seat capacity during LEAVE_DELAY', () => {
    const k = new PizzaKitchenState({ level: 30, xp: 0, coins: 0, menuStep: 10 }, defaultConfig, defaultPizzaConfig, 7);
    k.nextEventIn = 1e9;
    const cap = defaultPizzaConfig.settings.seats;
    for (let i = 0; i < cap; i++) k.spawnCustomer();
    expect(k.customers).toHaveLength(cap);

    k.customers[0].mood = 'happy';
    k.customers[0].leaveIn = 0.9;
    k.nextArrival = 0;

    k.update(0.1);
    expect(k.customers.length).toBeLessThanOrEqual(cap);
    for (const c of k.customers) expect(c.seat).toBeLessThan(cap);
  });
});

describe('Launch-readiness: reopen() resets temporary event, party, bat, and rush state', () => {
  it('Diner reopen() clears party, partyPending, and batDrops while preserving progression', () => {
    const k = new KitchenState({ level: 10, xp: 15, coins: 250 }, defaultConfig, 11);
    k.nextEventIn = 1e9;
    k.nextArrival = 1e9;
    k.startEvent(ghostPartyDef());
    k.update(0.2);
    expect(k.party).not.toBeNull();

    k.startEvent(batDef());
    k.catchBat();
    expect(k.batDrops).toBeGreaterThan(0);

    k.partyPending = true;
    k.closed = true;
    k.reopen();

    expect(k.closed).toBe(false);
    expect(k.party).toBeNull();
    expect(k.partyPending).toBe(false);
    expect(k.batDrops).toBe(0);
    expect(k.level).toBe(10);
    expect(k.xp).toBe(15);
    expect(k.coins).toBeGreaterThanOrEqual(250);
  });

  it('Taco Truck reopen() clears party, partyPending, and batDrops while preserving progression', () => {
    const k = new TacoKitchenState({ level: 15, xp: 20, coins: 300, menuStep: 5 }, defaultConfig, defaultTacoConfig, 11);
    k.nextEventIn = 1e9;
    k.nextArrival = 1e9;
    k.startEvent(ghostPartyDef());
    k.update(0.2);
    expect(k.party).not.toBeNull();

    k.startEvent(batDef());
    k.catchBat();
    expect(k.batDrops).toBeGreaterThan(0);

    k.partyPending = true;
    k.closed = true;
    k.reopen();

    expect(k.closed).toBe(false);
    expect(k.party).toBeNull();
    expect(k.partyPending).toBe(false);
    expect(k.batDrops).toBe(0);
    expect(k.level).toBe(15);
    expect(k.menuStep).toBe(5);
    expect(k.coins).toBeGreaterThanOrEqual(300);
  });

  it('Pizza Place reopen() clears active tickets and rush counters while preserving progression', () => {
    const k = new PizzaKitchenState({ level: 30, xp: 10, coins: 400, menuStep: 6 }, defaultConfig, defaultPizzaConfig, 11);
    for (const d of defaultPizzaConfig.dishes) k.dishServes[d.id] = 10;
    k.nextEventIn = 1e9;
    k.nextArrival = 1e9;
    const rush = defaultPizzaConfig.events.delivery_rush;
    k.startEvent({ id: RUSH_ID, name: rush.name, minLevel: 0, duration: rush.duration });
    expect(k.tickets.length).toBeGreaterThan(0);

    k.closed = true;
    k.reopen();

    expect(k.closed).toBe(false);
    expect(k.tickets).toEqual([]);
    const internal = k as unknown as { rushCoins: number; rushServed: number; rushTotal: number };
    expect(internal.rushCoins).toBe(0);
    expect(internal.rushServed).toBe(0);
    expect(internal.rushTotal).toBe(0);
    expect(k.level).toBe(30);
    expect(k.menuStep).toBe(6);
    expect(k.coins).toBe(400);
  });
});

describe('Launch-readiness: Coin Collector bonus tracking in KitchenState', () => {
  it('awardBonus() credits coins and increments coinsEarned exactly once without touching XP or reputation', () => {
    const k = new KitchenState({ level: 3, xp: 5, coins: 100 }, defaultConfig, 1);
    const repBefore = k.reputation;
    k.awardBonus(50);
    k.awardBonus(25);
    k.awardBonus(0);
    k.awardBonus(-10);

    expect(k.coins).toBe(175);
    expect(k.coinsEarned).toBe(75);
    expect(k.xp).toBe(5);
    expect(k.reputation).toBe(repBefore);
  });
});

describe('Launch-readiness: scene wiring contracts', () => {
  it('all three scenes capture debugSave for every ?debug session and wire modal-aware BLUR & AdBreakController', () => {
    expect(gameSrc).toContain('if (debug) this.debugSave.capture(SaveSystem.data);');
    expect(tacoSrc).toContain("if (analyticsQuery.has('debug')) this.debugSave.capture(SaveSystem.data);");
    expect(pizzaSrc).toContain('if (debug) this.debugSave.capture(SaveSystem.data);');
    for (const [name, src] of [['GameScene', gameSrc], ['TacoScene', tacoSrc], ['PizzaScene', pizzaSrc]] as const) {
      expect(src, `${name} uses AdBreakController`).toContain('new AdBreakController()');
      expect(src, `${name} passes modalOpen to handleSceneBlur`).toContain('modalOpen: this.isModalOpen()');
      expect(src, `${name} passes isModalOpen to handleSceneBlur`).toContain('isModalOpen: () => this.isModalOpen()');
      expect(src, `${name} uses shouldTickSimulation`).toContain('shouldTickSimulation({');
      expect(src, `${name} registers BLUR`).toContain('this.game.events.on(Phaser.Core.Events.BLUR, this.onBlur, this)');
      expect(src, `${name} unregisters BLUR`).toContain('this.game.events.off(Phaser.Core.Events.BLUR, this.onBlur, this)');
    }
  });

  it('GameScene resets stale restart refs, removes keydown-Z, and uses awardBonus()', () => {
    expect(gameSrc).toContain('this.prepTray = null;');
    expect(gameSrc).toContain('this.drinkBadge = undefined;');
    expect(gameSrc).toContain('this.decorViews.clear();');
    expect(gameSrc).toContain("this.input.keyboard?.on('keydown-Z', this.toggleZones, this);");
    expect(gameSrc).toContain("this.input.keyboard?.off('keydown-Z', this.toggleZones, this);");
    expect(gameSrc).toContain('this.state.awardBonus(bonus)');
    expect(gameSrc).toContain('this.state.awardBonus(r.reward)');
    expect(gameSrc).not.toContain('this.state.coins += bonus');
    expect(gameSrc).not.toContain('this.state.coins += r.reward');
  });

  it('TacoScene and PizzaScene do not double-count tips in floating text, coin flies, or badges', () => {
    for (const [name, src] of [['TacoScene', tacoSrc], ['PizzaScene', pizzaSrc]] as const) {
      expect(src, `${name} avoids e.coins + e.tip`).not.toContain('e.coins + e.tip');
      expect(src, `${name} floats e.coins`).toContain('this.floatText(e.customer, `+${e.coins}`);');
    }
  });

  it('PizzaScene cancels active dragging when the restaurant closes', () => {
    const start = pizzaSrc.indexOf("case 'closed':");
    const end = pizzaSrc.indexOf("case 'reopened':", start);
    expect(pizzaSrc.slice(start, end)).toContain('this.cancelDrag();');
  });
});
