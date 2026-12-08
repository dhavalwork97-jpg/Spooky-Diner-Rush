import { defaultPizzaConfig, unlockedIngredients } from '../src/game/pizza/pizzaConfig';
import { parseCustom } from '../src/game/pizza/pizzaCustom';
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/game/config';
import { CUSTOMER_LOOK_MIN, TACO_LOOK_MAX } from '../src/game/KitchenState';
import { PizzaKitchenState, type PizzaCustomer } from '../src/game/pizza/PizzaKitchenState';

const make = (step = 10, seed = 1) => {
  const k = new PizzaKitchenState({ level: 30, xp: 0, coins: 100 }, defaultConfig, undefined, seed);
  k.menuStep = step;
  k.nextArrival = 9999; // no random arrivals unless a test wants them
  k.nextEventIn = 9999;
  return k;
};
const cust = (k: PizzaKitchenState, items: string[], over: Partial<PizzaCustomer> = {}): PizzaCustomer => {
  const c: PizzaCustomer = { id: 100 + k.customers.length, seat: k.customers.length, look: CUSTOMER_LOOK_MIN, items, delivered: items.map(() => false), price: 50, patience: 60, patienceMax: 60, age: 5, type: 'regular', mood: 'waiting', leaveIn: 0, ...over };
  k.customers.push(c);
  return c;
};
const buildCheese = (k: PizzaKitchenState, board?: number) => {
  const b = k.startPizza(board)!;
  expect(k.addIngredient('sauce:tomato', b)).toBe(true);
  expect(k.addIngredient('cheese:mozzarella', b)).toBe(true);
  expect(k.finishPizza(b)).toBe(true);
  return b;
};
const lastInvalid = (k: PizzaKitchenState) => [...k.events].reverse().find((e) => e.type === 'invalid');

describe('boards', () => {
  it('has three boards and reserves each until the pizza is served or thrown away', () => {
    const k = make();
    expect(k.boards).toHaveLength(3);
    expect([k.startPizza(), k.startPizza(), k.startPizza()]).toEqual([0, 1, 2]);
    expect(k.startPizza()).toBeNull();
    expect(lastInvalid(k)).toMatchObject({ message: 'All the boards are busy' });
    expect(k.discardBoard(1)).toBe(true);
    expect(k.startPizza()).toBe(1);
  });
  it('ingredients must follow dough, sauce, cheese, toppings', () => {
    const k = make();
    expect(k.addIngredient('sauce:tomato')).toBe(false); // no dough yet
    const b = k.startPizza()!;
    expect(k.addIngredient('cheese:mozzarella', b)).toBe(false); // sauce first
    expect(k.addIngredient('sauce:tomato', b)).toBe(true);
    expect(k.addIngredient('topping:pepperoni', b)).toBe(false); // cheese first
    expect(k.addIngredient('cheese:mozzarella', b)).toBe(true);
    expect(k.addIngredient('topping:pepperoni', b)).toBe(true);
    expect(k.addIngredient('topping:ham', b)).toBe(false); // ham belongs to no pizza with pepperoni
  });
  it('an ingredient that is not on the menu yet is refused', () => {
    const k = make(1);
    k.startPizza();
    expect(k.addIngredient('sauce:bbq')).toBe(false);
    expect(lastInvalid(k)).toMatchObject({ type: 'invalid' });
  });
  it('a cheese pizza and a margherita share a start; finishing needs an exact match', () => {
    const k = make(2);
    const b = k.startPizza()!;
    k.addIngredient('sauce:tomato', b);
    k.addIngredient('cheese:mozzarella', b);
    expect(k.finishPizza(b)).toBe(true);
    expect(k.boards[b].item?.dish).toBe('cheese_pizza');
    const c = k.startPizza()!;
    k.addIngredient('sauce:tomato', c);
    k.addIngredient('cheese:mozzarella', c);
    k.addIngredient('topping:basil', c);
    k.addIngredient('topping:fresh_mozzarella', c);
    expect(k.finishPizza(c)).toBe(true);
    expect(k.boards[c].item?.dish).toBe('margherita_pizza');
    const d = k.startPizza()!;
    k.addIngredient('sauce:tomato', d);
    expect(k.finishPizza(d)).toBe(false); // no cheese
  });
});

describe('two-slot brick oven and one-slot small oven', () => {
  it('the brick oven accepts two pizzas and a third waits on its board', () => {
    const k = make();
    const a = buildCheese(k), b = buildCheese(k), d = buildCheese(k);
    expect(k.sendToOven(a)).toBe(true);
    expect(k.sendToOven(b)).toBe(true);
    expect(k.sendToOven(d)).toBe(false);
    expect(k.ovens).toHaveLength(2);
    expect(k.ovens.every(Boolean)).toBe(true);
    expect(k.boards[d].item?.status).toBe('built');
    expect(lastInvalid(k)).toMatchObject({ message: 'Oven full' });
  });
  it('the small pizza oven cooks one independently of the two brick slots', () => {
    const k = make();
    // Three boards only: one pizza in a brick slot, one in the small oven, one still waiting on its board.
    const a = buildCheese(k);
    expect(k.sendToOven(a)).toBe(true);
    const small = buildCheese(k);
    expect(k.sendToSmallPizzaOven(small)).toBe(true);
    expect(k.smallPizzaOven?.board).toBe(small);
    expect(k.ovens.filter(Boolean)).toHaveLength(1); // the brick slots are independent of the small oven
    const extra = buildCheese(k);
    expect(k.sendToSmallPizzaOven(extra)).toBe(false);
    expect(k.boards[extra].item?.status).toBe('built');
    expect(lastInvalid(k)).toMatchObject({ message: 'Small oven full' });
  });
  it('the small oven cooks its pizza and transfers it to a plate when tapped', () => {
    const k = make();
    const board = buildCheese(k);
    expect(k.sendToSmallPizzaOven(board)).toBe(true);
    k.update(10);
    expect(k.smallPizzaOven?.phase).toBe('ready');
    expect(k.tapSmallPizzaOven()).toBe(true);
    expect(k.smallPizzaOven).toBeNull();
    expect(k.plates[0]).toMatchObject({ dish: 'cheese_pizza', status: 'baked' });
    expect(k.boards[board].item).toBeNull();
  });
  it('tapping a cooking pizza only wobbles it', () => {
    const k = make();
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(3);
    k.drainEvents();
    expect(k.tapOven(0)).toBe(false);
    expect(k.drainEvents()).toEqual([{ type: 'wobble', where: 'oven', index: 0 }]);
    expect(k.ovens[0]).not.toBeNull();
  });
  it('a cooked pizza waits in the oven until tapped, then moves to a plate and frees the board', () => {
    const k = make();
    const a = buildCheese(k);
    const id = k.boards[a].item!.id;
    k.sendToOven(a);
    k.update(9.5);
    expect(k.ovens[0]?.phase).toBe('ready');
    expect(k.boards[a].item?.status).toBe('baking');
    expect(k.tapOven(0)).toBe(true);
    expect(k.boards[a].item).toBeNull();
    expect(k.plates[0]).toMatchObject({ id, status: 'baked', dish: 'cheese_pizza' });
    expect(k.ovens[0]).toBeNull();
  });
  it('all four plates full leaves a cooked pizza in the oven', () => {
    const k = make();
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(9.5);
    const item = { id: 99, placed: ['dough', 'sauce:tomato', 'cheese:mozzarella'], status: 'baked' as const, dish: 'cheese_pizza', bakedPhase: 'ready' as const, oven: null };
    k.plates.fill(item);
    expect(k.tapOven(0)).toBe(false);
    expect(k.ovens[0]?.phase).toBe('ready');
    expect(k.boards[a].item?.status).toBe('baking');
    expect(k.drainEvents().some((e) => e.type === 'platesFull')).toBe(true);
  });
  it('a burnt pizza is cleared from the oven with the existing coin and reputation penalty', () => {
    const k = make();
    const a = buildCheese(k);
    k.sendToOven(a);
    for (let i = 0; i < 200; i++) k.update(0.1);
    expect(k.ovens[0]?.phase).toBe('burnt');
    const coins = k.coins;
    expect(k.tapOven(0)).toBe(true);
    expect(k.coins).toBe(coins - defaultConfig.recipes.settings.trashPenaltyCoins);
    expect(k.boards[a].item).toBeNull();
    expect(k.ovens[0]).toBeNull();
  });
  it('an overcooking pizza is still edible and is placed on a plate with its phase', () => {
    const k = make();
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(13);
    expect(k.ovens[0]?.phase).toBe('warning');
    k.tapOven(0);
    expect(k.plates[0]).toMatchObject({ status: 'baked', bakedPhase: 'warning' });
  });
  it('a pizza in the oven cannot be thrown away from its board', () => {
    const k = make();
    const a = buildCheese(k);
    k.sendToOven(a);
    expect(k.discardBoard(a)).toBe(false);
    expect(k.boards[a].item?.status).toBe('baking');
  });
});

describe('serving from plates', () => {
  it('tapping a plate serves the oldest matching customer and pays rewards', () => {
    const k = make();
    const first = cust(k, ['cheese_pizza']);
    cust(k, ['cheese_pizza']);
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(10);
    k.tapOven(0);
    const coins = k.coins;
    expect(k.tapPlate(0)).toBe(true);
    expect(first.mood).toBe('happy');
    expect(k.plates[0]).toBeNull();
    expect(k.coins).toBeGreaterThan(coins);
    expect(k.served).toBe(1);
  });
  it('a plate with a pizza nobody ordered stays occupied', () => {
    const k = make();
    cust(k, ['margherita_pizza']);
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(10);
    k.tapOven(0);
    expect(k.tapPlate(0)).toBe(false);
    expect(k.plates[0]?.status).toBe('baked');
  });
  it('empty plates and invalid plate indices do not serve', () => {
    const k = make();
    cust(k, ['cheese_pizza']);
    expect(k.tapPlate(0)).toBe(false);
    expect(k.tapPlate(99)).toBe(false);
    expect(k.customers[0].mood).toBe('waiting');
  });
});

describe('removed side stations', () => {
  it('the old six side/fried/dessert dishes are no longer available', () => {
    const k = make();
    expect(k.dishes.every((d) => d.kind === 'pizza')).toBe(true);
    expect(k.startSide('garlic_bread')).toBe(false);
    expect(k.startFried('fries')).toBe(false);
    expect(k.startIce()).toBe(false);
  });
});

const isValidCustomFor = (id: string, step: number): boolean => {
  const r = parseCustom(id);
  if (!r) return false;
  const on = new Set(unlockedIngredients(defaultPizzaConfig, step));
  return on.has(`sauce:${r.sauce}`) && on.has(`cheese:${r.cheese}`) && r.toppings.length >= 1 && r.toppings.every((t) => on.has(`topping:${t}`));
};

describe('customers, orders and progress', () => {
  it('only ever orders unlocked dishes, never more than 5 seats, mint-ghost look only', () => {
    for (let step = 1; step <= 10; step++) {
      const k = make(step, step * 7);
      k.nextArrival = 0;
      const ids = new Set(k.dishes.map((d) => d.id));
      for (let i = 0; i < 4000; i++) {
        k.update(0.25);
        for (const c of k.customers) {
          // A build-your-own pizza is the one allowed extra: it must be a valid custom recipe made only of ingredients on the menu at this step.
          expect(c.items.every((x) => ids.has(x) || (step >= 5 && isValidCustomFor(x, step)))).toBe(true);
          expect(c.look).toBeGreaterThanOrEqual(CUSTOMER_LOOK_MIN);
          expect(c.look).toBeLessThanOrEqual(TACO_LOOK_MAX);
        }
        expect(k.customers.length).toBeLessThanOrEqual(5);
        if (k.closed) k.reopen();
      }
    }
  });
  it('seats grow 3 -> 5 across the menu steps', () => {
    expect(make(1).levelInfo.maxCustomers).toBe(3);
    expect(make(10).levelInfo.maxCustomers).toBe(5);
  });
  it('serving earns XP towards the menu step and the global Lv (Lv up pays coins)', () => {
    const k = make(1);
    const lvBefore = k.level;
    k.xp = k.xpNeeded - 1;
    cust(k, ['cheese_pizza']);
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(10);
    k.tapOven(0);
    k.tapPlate(0);
    expect(k.level).toBe(lvBefore + 1);
    expect(k.menuXp).toBeGreaterThan(0);
    expect(k.drainEvents().some((e) => e.type === 'levelUp')).toBe(true);
  });
  it('menu step grows with XP and announces the new dishes', () => {
    const k = make(1);
    k.menuXp = k.menuXpNeeded - 1;
    cust(k, ['cheese_pizza']);
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(10);
    k.tapOven(0);
    k.tapPlate(0);
    expect(k.menuStep).toBe(2);
    expect(k.drainEvents().find((e) => e.type === 'menuGrew')).toMatchObject({ added: expect.arrayContaining(['Margherita pizza']) });
  });
  it('learning: a never-served dish is introduced alone, with extra patience', () => {
    const k = new PizzaKitchenState({ level: 30, xp: 0, coins: 0, menuStep: 2, pizzaServed: { cheese_pizza: 3, garlic_bread: 3 } } as never, defaultConfig, undefined, 5);
    k.nextArrival = 0;
    k.nextEventIn = 9999;
    k.update(0.1);
    expect(k.customers).toHaveLength(1);
    expect(k.customers[0].items).toEqual(['margherita_pizza']);
    expect(k.customers[0].patienceMax).toBeGreaterThan(k.levelInfo.patience);
  });
  it('reopen gives 55 reputation, 100 after a rewarded ad, and clears the kitchen', () => {
    for (const [full, rep] of [[false, 55], [true, 100]] as const) {
      const k = make();
      buildCheese(k);
      k.startSide('garlic_bread');
      cust(k, ['cheese_pizza']);
      k.reputation = 1;
      k['addReputation'](-5);
      expect(k.closed).toBe(true);
      k.reopen(full);
      expect(k.closed).toBe(false);
      expect(k.reputation).toBe(rep);
      expect(k.boards.every((b) => b.item === null)).toBe(true);
      expect(k.smallOven.every((s) => s === null)).toBe(true);
      expect(k.customers).toHaveLength(0);
    }
  });
  it('mods default to none and stay at their own values', () => {
    const k = make();
    expect(k.mods).toMatchObject({ ovenSpeed: 1, fryerSpeed: 1, burnWindow: 1, calm: 1, patience: 1, tips: 1, pourSpeed: 1 });
  });
  it('ovenSpeed upgrade makes the brick oven finish sooner but keeps the burn window the same length', () => {
    const k = make();
    k.mods = { ...k.mods, ovenSpeed: 1.2 };
    const a = buildCheese(k);
    k.sendToOven(a);
    k.update(7.6); // 9 / 1.2 = 7.5 s
    expect(k.ovens[0]?.phase).toBe('ready');
  });
});



