import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/game/config';
import { CUSTOMER_LOOK_MIN } from '../src/game/KitchenState';
import { defaultPizzaConfig } from '../src/game/pizza/pizzaConfig';
import { PizzaKitchenState, type PizzaCustomer } from '../src/game/pizza/PizzaKitchenState';
import { tapPizzaZone } from '../src/game/pizza/pizzaZones';

const zone = (id: string) => defaultPizzaConfig.zones.find((z) => z.id === id)!;
const kitchen = () => {
  const k = new PizzaKitchenState({ level: 30, xp: 0, coins: 0, menuStep: 10, menuXp: 0 }, defaultConfig, defaultPizzaConfig);
  k.nextArrival = 1e9;
  k.nextEventIn = 1e9;
  return k;
};
const customer = (k: PizzaKitchenState, items: string[]): PizzaCustomer => {
  const c: PizzaCustomer = { id: 100 + k.customers.length, seat: k.customers.length, look: CUSTOMER_LOOK_MIN, items, delivered: items.map(() => false), price: 50, patience: 60, patienceMax: 60, age: 5, type: 'regular', mood: 'waiting', leaveIn: 0 };
  k.customers.push(c);
  return c;
};
/** Build a cheese pizza, bake it in a brick slot until it is ready (not burnt) and return the slot. */
const readyPizza = (k: PizzaKitchenState): number => {
  const b = k.startPizza()!;
  k.addIngredient('sauce:tomato', b);
  k.addIngredient('cheese:mozzarella', b);
  k.finishPizza(b);
  expect(k.sendToOven(b)).toBe(true);
  const slot = k.ovens.findIndex((o) => o && o.board === b);
  const o = k.ovens[slot]!;
  o.t = defaultPizzaConfig.timed.pizza.readyAfter + 0.1;
  o.phase = 'ready';
  return slot;
};

describe('Pizza Place four serving plates', () => {
  it('has four plate zones, plate_1 to plate_4', () => {
    expect(kitchen().plates).toHaveLength(4);
    for (let i = 1; i <= 4; i++) expect(zone(`plate_${i}`).action).toBe('plate');
  });

  it('a ready pizza nobody ordered goes onto a plate and does not burn', () => {
    const k = kitchen();
    const slot = readyPizza(k);
    expect(k.tapOven(slot)).toBe(true);
    expect(k.ovens[slot]).toBeNull();
    expect(k.plates.filter(Boolean)).toHaveLength(1);
    expect(k.plates[0]?.dish).toBe('cheese_pizza');
    for (let n = 0; n < 4000; n++) k.update(0.05); // a long time: still there, never burnt
    expect(k.plates[0]?.dish).toBe('cheese_pizza');
  });

  it('a plated pizza serves a customer who orders it later', () => {
    const k = kitchen();
    k.tapOven(readyPizza(k));
    const c = customer(k, ['cheese_pizza']);
    expect(k.tapPlate(0)).toBe(true);
    expect(k.plates[0]).toBeNull();
    expect(c.delivered[0]).toBe(true);
  });

  it('tapping a plate nobody wants keeps the pizza on it', () => {
    const k = kitchen();
    k.tapOven(readyPizza(k));
    expect(k.tapPlate(0)).toBe(false);
    expect(k.plates[0]?.dish).toBe('cheese_pizza');
  });

  it('tapping the plate zone does the same as tapPlate', () => {
    const k = kitchen();
    k.tapOven(readyPizza(k));
    const c = customer(k, ['cheese_pizza']);
    tapPizzaZone(k, zone('plate_1'));
    expect(c.delivered[0]).toBe(true);
  });

  it('when all four plates are full the pizza stays in the oven', () => {
    const k = kitchen();
    const slot = readyPizza(k);
    k.plates = k.plates.map(() => ({ dish: 'cheese_pizza', status: 'baked' }) as never);
    expect(k.tapOven(slot)).toBe(false);
    expect(k.ovens[slot]).not.toBeNull();
  });

  it('reopening clears the plates', () => {
    const k = kitchen();
    k.tapOven(readyPizza(k));
    k.closed = true;
    k.reopen();
    expect(k.plates.every((p) => p === null)).toBe(true);
  });
});
