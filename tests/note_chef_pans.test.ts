import { describe, expect, it } from 'vitest';
import { CORNER_NOTE } from '../src/game/orderNote';

const sources = import.meta.glob('/src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const src = (f: string): string => sources[`/${f}`] ?? '';

describe('smaller sticky note', () => {
  it('is drawn at 65% size, with the tap area and corner box following', () => {
    expect(src('src/views/OrderNote.ts')).toContain('const SCALE = 0.65;');
    expect(CORNER_NOTE.half).toBeLessThanOrEqual(30);
  });
});

describe('kitchen chef bubble', () => {
  it('is hidden by one switch, and never shows a line while hidden', () => {
    const t = src('src/views/ChefBubble.ts');
    expect(t).toContain('const CHEF_BUBBLE_VISIBLE = false;');
    expect(t).toContain('if (!CHEF_BUBBLE_VISIBLE) return;');
    expect(t).toContain('visible && CHEF_BUBBLE_VISIBLE');
  });
});

describe('Taco pans are drawn once, on the painted pans', () => {
  it('back pans are no longer lifted off the painted pan, and the back-right pan is shifted onto its painted pan', () => {
    const t = src('src/views/TacoViews.ts');
    expect(t).not.toContain('BACK_PAN_LIFT');
    expect(t).toMatch(/const PAN_VIEW_DX = \[0, 0, 0, -0\.\d+\];/);
  });
});
