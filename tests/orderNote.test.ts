import { describe, expect, it } from 'vitest';
import { dinerOrderNote, dishOrderNote, tallyOrders } from '../src/game/orderNote';

const cust = (mood: string, items: string[], delivered: boolean[] = items.map(() => false)) => ({ mood, items, delivered });

describe('order note', () => {
  it('counts each recipe once per pending item and sorts by count', () => {
    const r = dinerOrderNote({ customers: [cust('waiting', ['burger', 'fries']), cust('waiting', ['burger', 'cheeseburger', 'nuggets'])] });
    expect(r.lines).toEqual([
      { name: 'Burger', count: 2 },
      { name: 'Cheeseburger', count: 1 },
      { name: 'Fries', count: 1 },
      { name: 'Nuggets', count: 1 },
    ]);
    expect(r.total).toBe(5);
  });

  it('leaves out drinks and ice cream, delivered items and customers who are no longer waiting', () => {
    const r = dinerOrderNote({
      customers: [cust('waiting', ['burger', 'drink', 'icecream', 'fries'], [false, false, false, true]), cust('happy', ['pizza']), cust('angry', ['pizza'])],
    });
    expect(r.lines).toEqual([{ name: 'Burger', count: 1 }]);
    expect(r.total).toBe(1);
  });

  it('uses dish names for taco and pizza and skips anything that is not a dish (drinks)', () => {
    const dishes: Record<string, { name: string }> = { crunchy: { name: 'Chicken taco' }, veg: { name: 'Veggie soft taco' } };
    const r = dishOrderNote({ customers: [cust('waiting', ['crunchy', 'cola', 'veg']), cust('waiting', ['crunchy'])], dishDef: (id) => dishes[id] });
    expect(r.lines).toEqual([
      { name: 'Chicken taco', count: 2 },
      { name: 'Veggie soft taco', count: 1 },
    ]);
  });

  it('is empty when nobody is waiting', () => {
    expect(tallyOrders([], () => 'x')).toEqual({ lines: [], total: 0 });
  });
});
