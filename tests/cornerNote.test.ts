import { describe, expect, it } from 'vitest';
import restaurants from '../data/restaurants.json';
import { fitBackground, normToLogical } from '../src/kitchen/zones';
import { defaultTacoConfig as taco } from '../src/game/taco/tacoConfig';
import { CORNER_NOTE } from '../src/game/orderNote';
import { MENU_BUTTON_RECTS, MENU_PANEL_RECT } from '../src/views/MenuButtons';

type R = { x: number; y: number; width: number; height: number };
const overlap = (a: R, b: R) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const note: R = { x: CORNER_NOTE.x - CORNER_NOTE.half, y: CORNER_NOTE.y - CORNER_NOTE.half, width: CORNER_NOTE.half * 2, height: CORNER_NOTE.half * 2 };

describe('corner sticky note (Spooky Diner and Taco Truck)', () => {
  it('sits in the far-right corner, inside the canvas', () => {
    expect(note.x + note.width).toBeLessThanOrEqual(1282);
    expect(note.x).toBeGreaterThan(1180);
  });
  it('covers no tap zone in the diner or the Taco Truck', () => {
    const r = restaurants.restaurants[0];
    const dinerBg = fitBackground(1280, 698, r.backgroundSize.width, r.backgroundSize.height);
    for (const z of r.zones) expect(overlap(note, normToLogical(z as never, dinerBg)), `diner zone ${z.id}`).toBe(false);
    const tacoBg = fitBackground(1280, 698, taco.art.width, taco.art.height);
    for (const z of taco.zones) expect(overlap(note, normToLogical(z as never, tacoBg)), `taco zone ${z.id}`).toBe(false);
  });
  it('does not touch the Options button or the dropdown panel', () => {
    for (const b of MENU_BUTTON_RECTS) expect(overlap(note, b)).toBe(false);
    expect(overlap(note, MENU_PANEL_RECT)).toBe(false);
  });
});
