import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import assets from '../data/assets.json';
import { coverScale } from '../src/game/startup';

const sources = { ...import.meta.glob('/src/**/*.ts', { query: '?raw', import: 'default', eager: true }), ...import.meta.glob('/vite.config.ts', { query: '?raw', import: 'default', eager: true }) } as Record<string, string>;
const src = (p: string): string => sources[`/${p}`] ?? '';
const exists = (glob: Record<string, unknown>, p: string): boolean => Object.keys(glob).includes(`/${p}`);

describe('cover loading screen', () => {
  it('the cover image ships at the supplied size (1672 x 941) and is the one BootScene loads', () => {
    expect(exists(import.meta.glob('/public/assets/loading/*', { query: '?url' }), 'public/assets/loading/cover.webp')).toBe(true);
    const b = readFileSync('public/assets/loading/cover.webp');
    expect([b.toString('latin1', 0, 4), b.toString('latin1', 8, 12), b.toString('latin1', 12, 16)]).toEqual(['RIFF', 'WEBP', 'VP8L']); // lossless: pixels identical to the supplied PNG
    const bits = b.readUIntLE(21, 4);
    expect({ w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }).toEqual({ w: 1672, h: 941 });
    expect(src('src/scenes/BootScene.ts')).toContain("'assets/loading/cover.webp'");
  });
  it('covers the 1280 x 698 screen without stretching, and crops only a sliver', () => {
    const s = coverScale(1672, 941);
    expect(s).toBeCloseTo(1280 / 1672, 6); // width-limited: the full width is shown
    const croppedH = 941 * s - 698;
    expect(croppedH).toBeGreaterThanOrEqual(0);
    expect(croppedH).toBeLessThan(30); // about 22 px split between top and bottom, so title and chef stay whole
    expect(coverScale(1000, 1000, 1280, 698)).toBeCloseTo(1.28, 6); // a squarer image is cropped top and bottom, never letterboxed
  });
  it('the progress bar, loader error report and asset validation are still in BootScene', () => {
    const t = src('src/scenes/BootScene.ts');
    expect(t).toContain("this.load.on('progress'");
    expect(t).toContain("this.load.on('loaderror'");
    expect(t).toContain("assertValid('assets.json'");
  });
  it('CrazyGames: loadingStart before the game starts, loadingStop right before the first scene', () => {
    const m = src('src/main.ts');
    expect(m.indexOf('CrazyGames.loadingStart()')).toBeGreaterThan(-1);
    expect(m.indexOf('CrazyGames.loadingStart()')).toBeLessThan(m.indexOf('start();'));
    const t = src('src/scenes/BootScene.ts');
    expect(t.indexOf('CrazyGames.loadingStop()')).toBeGreaterThan(-1);
    expect(t.indexOf('CrazyGames.loadingStop()')).toBeLessThan(t.indexOf('this.scene.start(next'));
  });
});

describe('old startup is gone', () => {
  it('no title scene, intro video or their art are left', () => {
    expect(exists(import.meta.glob('/src/scenes/*.ts', { query: '?url' }), 'src/scenes/TitleScene.ts')).toBe(false);
    expect(Object.keys(import.meta.glob('/public/assets/intro/*', { query: '?url' }))).toEqual([]);
    expect((assets as { assets: { key: string; file: string }[] }).assets.filter((a) => a.key.startsWith('title_') || a.file.includes('assets/intro/'))).toEqual([]);
    expect(src('src/main.ts')).not.toMatch(/TitleScene/);
    expect(src('src/build/target.ts')).not.toMatch(/INTRO_VIDEO/);
    expect(src('vite.config.ts')).not.toMatch(/intro/i);
  });
  it('no source file still points at the removed intro folder or the Title scene', () => {
    const files = Object.entries(sources).filter(([f]) => f.startsWith('/src/'));
    expect(files.length).toBeGreaterThan(50);
    for (const [f, t] of files) {
      expect(t, f).not.toMatch(/assets\/intro\//);
      expect(t, f).not.toMatch(/scene\.start\('Title'|'Title'/);
    }
  });
});
