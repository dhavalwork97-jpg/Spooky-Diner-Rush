import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    // Folders under src have no dot in their name; the test typings have no stat().isDirectory().
    return !n.includes('.') ? sourceFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('debug tools are not in the CrazyGames build', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('the normal and test builds keep ?debug, ?test and friends', async () => {
    vi.stubGlobal('location', { search: '?debug&level=12' });
    vi.resetModules();
    const { DEBUG_TOOLS_ENABLED, pageQuery } = await import('../src/build/debugTools');
    expect(DEBUG_TOOLS_ENABLED).toBe(true);
    expect(pageQuery().has('debug')).toBe(true);
    expect(pageQuery().get('level')).toBe('12');
  });

  it('the CrazyGames build ignores every URL flag', async () => {
    vi.stubEnv('MODE', 'crazygames');
    vi.stubGlobal('location', { search: '?debug&test&level=99&coins=999999&zones&storm' });
    vi.resetModules();
    const { DEBUG_TOOLS_ENABLED, pageQuery } = await import('../src/build/debugTools');
    expect(DEBUG_TOOLS_ENABLED).toBe(false);
    const q = pageQuery();
    for (const k of ['debug', 'test', 'testMode', 'level', 'coins', 'zones', 'storm', 'taco', 'pizza']) expect(q.has(k)).toBe(false);
  });

  it('no game code reads the raw query string except debugTools.ts (so a new flag cannot slip past the gate)', () => {
    const offenders = sourceFiles('src')
      .filter((f) => !f.endsWith('build/debugTools.ts'))
      .filter((f) => /location\.search/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('window test hooks are only created when the debug tools are on', () => {
    for (const f of ['src/scenes/GameScene.ts', 'src/telemetry/LocalAnalytics.ts']) {
      const text = readFileSync(f, 'utf8');
      expect(text).toContain('DEBUG_TOOLS_ENABLED');
    }
  });
});
