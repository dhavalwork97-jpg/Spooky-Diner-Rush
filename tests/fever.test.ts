import { describe, expect, it } from 'vitest';
import { KitchenState } from '../src/game/KitchenState';

/** Serve one fries order quickly and return whether each combo event announced Fever. */
function fastServe(s: KitchenState): boolean[] {
  s.nextArrival = 0;
  s.update(0.01);
  const c = s.customers.find((x) => x.mood === 'waiting')!;
  c.items = ['fries'];
  c.delivered = [false];
  c.patience = c.patienceMax;
  s.slots[0].item = { id: 1, kind: 'fries', placed: [], building: false };
  s.drainEvents();
  s.serve(0, c.id);
  const announced = s.drainEvents().flatMap((e) => (e.type === 'comboChanged' ? [!!e.fever] : []));
  s.customers.length = 0;
  return announced;
}

describe('Haunted Fever', () => {
  it('is announced only on the serve that enters the top combo, and again after the combo is rebuilt', () => {
    const s = new KitchenState({ level: 1, xp: 0, coins: 0 }, undefined, 3);
    const max = s.cfg.combo.maxCombo;
    const run = () => Array.from({ length: max + 2 }, () => fastServe(s)).flat();
    const expected = [...Array(max - 1).fill(false), true, false, false];
    expect(run()).toEqual(expected);
    expect(s.isFever).toBe(true);
    s.combo = 0;
    expect(run()).toEqual(expected);
  });
});
