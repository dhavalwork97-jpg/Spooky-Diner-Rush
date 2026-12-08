import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import assets from '../data/assets.json';

const sources = import.meta.glob('/src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const files = Object.keys(import.meta.glob('/public/assets/art/*', { query: '?url' }));
const list = (assets as { assets: { key: string; file: string; width?: number; height?: number; lazy?: boolean }[] }).assets;

describe('chef art on the story card (greeting and recipe-unlock popups)', () => {
  it('the new chef is a boot-loaded asset whose file exists, at the supplied aspect ratio (1230 x 1278)', () => {
    const a = list.find((x) => x.key === 'chef_card');
    expect(a).toBeDefined();
    expect(a?.lazy).toBe(false);
    expect(files).toContain(`/public/${a?.file}`);
    const b = readFileSync(`public/${a?.file}`);
    expect([b.toString('latin1', 0, 4), b.toString('latin1', 8, 12)]).toEqual(['RIFF', 'WEBP']);
    const bits = b.readUIntLE(21, 4); // lossless header: 14-bit width-1, 14-bit height-1
    const w = (bits & 0x3fff) + 1;
    const h = ((bits >> 14) & 0x3fff) + 1;
    expect({ w, h }).toEqual({ w: a?.width, h: a?.height });
    expect(Math.abs(w / h - 1230 / 1278)).toBeLessThan(0.003);
  });
  it('StoryCard shows only the new chef, fitted with contain scaling, and no longer references the old one', () => {
    const t = sources['/src/views/Popups.ts'];
    expect(t).toContain("'chef_card'");
    expect(t).toContain('Math.min(220 / chef.width, 236 / chef.height)');
    expect(t).not.toMatch(/add\.image\([^)]*'chef'\)/);
  });
  it('the old chef texture is only used by the in-kitchen chef bubble', () => {
    const users = Object.entries(sources).filter(([, t]) => /['"]chef['"]/.test(t) && /add\.image|setTexture/.test(t)).map(([f]) => f);
    expect(users).toEqual(['/src/views/ChefBubble.ts']);
  });
});
