import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/game/config';
import { PizzaKitchenState } from '../src/game/pizza/PizzaKitchenState';
import { defaultPizzaConfig } from '../src/game/pizza/pizzaConfig';
import { tapPizzaZone } from '../src/game/pizza/pizzaZones';

const make = () => new PizzaKitchenState({ level: 30, xp: 0, coins: 0, menuStep: 1, pizzaServed: {} }, defaultConfig, defaultPizzaConfig, 1);
const zone = (id: string) => defaultPizzaConfig.zones.find((z) => z.id === id)!;
const cheesePizza = (k: PizzaKitchenState) => {
  tapPizzaZone(k, zone('dough_tray'));
  tapPizzaZone(k, zone('sauce_tomato'));
  tapPizzaZone(k, zone('cheese_mozzarella'));
};

describe('tapping an empty oven loads the pizza on the board', () => {
  it('small oven: a pizza still being built is finished and loaded in one tap', () => {
    const k = make();
    cheesePizza(k);
    expect(k.boards[0].item?.status).toBe('building');
    tapPizzaZone(k, zone('small_oven_pizza'));
    expect(k.smallPizzaOven?.phase).toBe('cooking');
    expect(k.boards[0].item?.status).toBe('baking');
  });
  it('brick oven: tapping the chosen empty slot loads that slot', () => {
    const k = make();
    cheesePizza(k);
    tapPizzaZone(k, zone('brick_oven_slot_2'));
    expect(k.ovens[1]?.phase).toBe('cooking');
    expect(k.ovens[0]).toBeNull();
  });
  it('an empty oven with nothing on the boards does nothing (and says nothing)', () => {
    const k = make();
    tapPizzaZone(k, zone('brick_oven_slot_1'));
    tapPizzaZone(k, zone('small_oven_pizza'));
    expect(k.ovens[0]).toBeNull();
    expect(k.smallPizzaOven).toBeNull();
    expect(k.drainEvents().filter((e) => e.type === 'invalid')).toHaveLength(0);
  });
});

describe('tapping a finished pizza on a board', () => {
  it('goes to the small oven when both brick slots are busy', () => {
    const k = make();
    for (let i = 0; i < 3; i++) {
      cheesePizza(k);
      const b = k.boards.findIndex((x) => x.item?.status === 'building');
      k.finishPizza(b);
      if (i < 2) k.sendToOven(b);
    }
    const third = k.boards.findIndex((x) => x.item?.status === 'built');
    expect(third).toBeGreaterThanOrEqual(0);
    expect(k.tapBoard(third)).toBe(true);
    expect(k.smallPizzaOven?.phase).toBe('cooking');
    expect(k.ovens.filter(Boolean)).toHaveLength(2);
  });
  it('prefers the brick oven when a slot is free', () => {
    const k = make();
    cheesePizza(k);
    const b = k.boards.findIndex((x) => x.item?.status === 'building');
    k.finishPizza(b);
    expect(k.tapBoard(b)).toBe(true);
    expect(k.ovens.filter(Boolean)).toHaveLength(1);
    expect(k.smallPizzaOven).toBeNull();
  });
});
