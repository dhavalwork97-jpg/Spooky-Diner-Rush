import { describe, expect, it } from 'vitest';
import { BUBBLE_ICON_SMALL, bubbleWidth, iconSize, SEAT_SPACING } from '../src/game/taco/tacoBubble';

describe('taco order bubble size', () => {
  it('gives smaller orders bigger pictures', () => {
    expect(iconSize(1)).toBeGreaterThan(iconSize(2));
    expect(iconSize(2)).toBeGreaterThan(iconSize(3));
    expect(iconSize(3)).toBe(BUBBLE_ICON_SMALL);
  });
  it('keeps one- and two-item bubbles inside their seat', () => {
    expect(bubbleWidth(1)).toBeLessThan(SEAT_SPACING);
    expect(bubbleWidth(2)).toBeLessThan(SEAT_SPACING);
  });
  it('never makes a three-item bubble wider than it was', () => {
    expect(bubbleWidth(3)).toBe(3 * (40 + 6) + 10);
  });
});
