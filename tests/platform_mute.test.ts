import { afterEach, describe, expect, it } from 'vitest';
import { CrazyGames } from '../src/sdk/crazygames';
import { AudioSystem } from '../src/systems/AudioSystem';
import { SaveSystem } from '../src/systems/SaveSystem';

const g = globalThis as unknown as { AudioContext?: unknown; CrazyGames?: unknown };

/** A fake Web Audio context where the gain wired straight to the speakers (the master) can be found and read. */
function fakeContext(): { master: () => { gain: { value: number } } } {
  const gains: { gain: { value: number }; target?: unknown }[] = [];
  const destination = {};
  const makeNode = (): Record<string, unknown> => ({
    connect(t: unknown) {
      (this as { target?: unknown }).target = t;
      return t;
    },
    disconnect: () => undefined,
    start: () => undefined,
    gain: { value: 1, setTargetAtTime: () => undefined },
    frequency: { value: 0 },
  });
  const ctx = {
    state: 'running',
    destination,
    resume: async () => undefined,
    suspend: async () => undefined,
    currentTime: 0,
    sampleRate: 100,
    createGain: () => {
      const n = makeNode() as { gain: { value: number }; target?: unknown };
      gains.push(n);
      return n;
    },
    createBiquadFilter: makeNode,
    createBufferSource: makeNode,
    createBuffer: () => ({ getChannelData: () => new Float32Array(200) }),
  };
  g.AudioContext = function () {
    return ctx;
  };
  return { master: () => gains.find((n) => n.target === destination) as { gain: { value: number } } };
}

describe('CrazyGames muteAudio setting', () => {
  afterEach(() => {
    delete g.AudioContext;
    delete g.CrazyGames;
    SaveSystem.data.settings.muted = false;
  });

  it('is "not muted" and never throws when the SDK is absent', () => {
    expect(CrazyGames.platformMuted()).toBe(false);
    const seen: boolean[] = [];
    expect(() => CrazyGames.watchPlatformMute((m) => seen.push(m))).not.toThrow();
    expect(seen).toEqual([false]);
  });

  it('reads the setting at start and follows every later change', () => {
    let listener: ((s: { muteAudio?: boolean }) => void) | undefined;
    g.CrazyGames = { SDK: { game: { settings: { muteAudio: true }, addSettingsChangeListener: (cb: (s: { muteAudio?: boolean }) => void) => (listener = cb) } } };
    const seen: boolean[] = [];
    CrazyGames.watchPlatformMute((m) => seen.push(m));
    listener?.({ muteAudio: false });
    listener?.({ muteAudio: true });
    listener?.({});
    expect(seen).toEqual([true, false, true, false]);
  });

  it('survives an SDK that throws', () => {
    g.CrazyGames = {
      SDK: {
        game: {
          get settings(): never {
            throw new Error('boom');
          },
        },
      },
    };
    expect(CrazyGames.platformMuted()).toBe(false);
  });
});

describe('platform mute in the audio system', () => {
  afterEach(() => {
    delete g.AudioContext;
    SaveSystem.data.settings.muted = false;
  });

  it('silences everything while the platform asks for it, and restores the player setting afterwards', () => {
    const ctx = fakeContext();
    const a = new AudioSystem();
    a.unlock();
    expect(ctx.master().gain.value).toBe(1);
    a.setPlatformMuted(true);
    expect(ctx.master().gain.value).toBe(0);
    a.setPlatformMuted(false);
    expect(ctx.master().gain.value).toBe(1);
  });

  it('the in-game mute button can never switch sound back on while the platform is muted', () => {
    const ctx = fakeContext();
    const a = new AudioSystem();
    a.unlock();
    a.setPlatformMuted(true);
    a.setMuted(false); // player taps the button to "unmute"
    expect(ctx.master().gain.value).toBe(0);
    expect(a.isSilenced()).toBe(true);
    a.setPlatformMuted(false);
    expect(ctx.master().gain.value).toBe(1);
  });

  it('the player own mute still works and survives the platform un-muting', () => {
    const ctx = fakeContext();
    const a = new AudioSystem();
    a.unlock();
    a.setMuted(true);
    a.setPlatformMuted(true);
    a.setPlatformMuted(false);
    expect(ctx.master().gain.value).toBe(0);
    expect(a.isSilenced()).toBe(true);
  });

  it('a platform mute that arrives before the first tap still applies once the sound starts', () => {
    const ctx = fakeContext();
    const a = new AudioSystem();
    a.setPlatformMuted(true); // SDK settings are known before the browser allows audio
    a.unlock();
    expect(ctx.master().gain.value).toBe(0);
  });
});
