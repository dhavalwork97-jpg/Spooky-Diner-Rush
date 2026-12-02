import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/game/config';
import { CUSTOMER_LOOK_MIN } from '../src/game/KitchenState';
import { PizzaKitchenState, type PizzaCustomer } from '../src/game/pizza/PizzaKitchenState';
import { comboBonus, isComboMeal } from '../src/game/pizza/pizzaCombo';
import { defaultPizzaConfig } from '../src/game/pizza/pizzaConfig';

const make = () => {
  const k = new PizzaKitchenState({ level: 30, xp: 0, coins: 0 }, defaultConfig, undefined, 3);
  k.menuStep = 10;
  k.nextArrival = 9999;
  k.nextEventIn = 9999;
  return k;
};
const cust = (k: PizzaKitchenState, items: string[]): PizzaCustomer => {
  const c: PizzaCustomer = { id: 100 + k.customers.length, seat: k.customers.length, look: CUSTOMER_LOOK_MIN, items, delivered: items.map(() => false), price: 80, patience: 60, patienceMax: 60, age: 5, type: 'regular', mood: 'waiting', leaveIn: 0 };
  k.customers.push(c);
  return c;
};
const bakedCheese = (k: PizzaKitchenState) => {
  const b = k.startPizza()!;
  k.addIngredient('sauce:tomato', b);
  k.addIngredient('cheese:mozzarella', b);
  k.finishPizza(b);
  k.sendToOven(b);
  k.update(10);
  k.tapOven(0);
  return b;
};
const combos = (k: PizzaKitchenState) => k.events.filter((e) => e.type === 'comboMeal');

describe('combo meal rule (pure)', () => {
  it('needs a pizza, a side and an ice cream together', () => {
    expect(isComboMeal(['pizza', 'side', 'dessert'])).toBe(true);
    expect(isComboMeal(['pizza', 'fried', 'dessert'])).toBe(true);
    expect(isComboMeal(['pizza', 'side'])).toBe(false);
    expect(isComboMeal(['pizza', 'dessert'])).toBe(false);
    expect(isComboMeal(['side', 'fried', 'dessert'])).toBe(false);
    expect(isComboMeal(['pizza', 'pizza', 'side'])).toBe(false);
    expect(isComboMeal([])).toBe(false);
  });
  it('bonus maths: about 25%, rounded, never negative', () => {
    expect(comboBonus(100, 40, 0.25, 0.25)).toEqual({ coins: 25, xp: 10 });
    expect(comboBonus(0, 0, 0.25, 0.25)).toEqual({ coins: 0, xp: 0 });
    expect(comboBonus(10, 10, 0.25, 0.25)).toEqual({ coins: 3, xp: 3 });
  });
  it('first-pass values are in the data file', () => {
    expect(defaultPizzaConfig.comboMeal).toEqual({ coinBonus: 0.25, xpBonus: 0.25 });
  });
});

describe('combo meal in the kitchen', () => {
  it('Pizza Place is pizza-only (no sides, fryer or ice cream), so a single pizza order never pays a combo bonus', () => {
    const k = make();
    expect(k.smallOven).toHaveLength(0);
    expect(k.fryer).toHaveLength(0);
    expect(k.ice).toHaveLength(0);
    const c = cust(k, ['cheese_pizza']);
    bakedCheese(k);
    expect(k.tapPlate(k.plates.findIndex((p) => p !== null))).toBe(true);
    expect(c.mood).toBe('happy');
    expect(combos(k)).toHaveLength(0);
  });
});
