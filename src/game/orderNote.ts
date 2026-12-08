// The kitchen sticky note: what the waiting customers still want cooked, per recipe, with counts. Pure data, no Phaser.
import type { ItemKind } from './config';

/** Diner and Taco Truck: the note is pinned in the far-right wall corner, clear of every tap zone and of the Options dropdown. */
export const CORNER_NOTE = { x: 1228, y: 264, half: 30 };

export interface NoteLine {
  name: string;
  count: number;
}
export interface OrderNoteData {
  lines: NoteLine[];
  total: number;
}
interface NoteCustomer {
  mood: string;
  items: readonly string[];
  delivered: readonly boolean[];
}

/** Tally the not-yet-delivered items of customers who are still waiting. `nameOf` returns a display name, or null for items the note skips (drinks, ice cream). */
export function tallyOrders(customers: readonly NoteCustomer[], nameOf: (id: string) => string | null): OrderNoteData {
  const counts = new Map<string, number>();
  for (const c of customers) {
    if (c.mood !== 'waiting') continue;
    c.items.forEach((id, i) => {
      if (c.delivered[i]) return;
      const name = nameOf(id);
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    });
  }
  const lines = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { lines, total: lines.reduce((n, l) => n + l.count, 0) };
}

const DINER_NAMES: Partial<Record<ItemKind, string>> = {
  burger: 'Burger',
  cheeseburger: 'Cheeseburger',
  garden_burger: 'Garden burger',
  deluxe_burger: 'Deluxe burger',
  fries: 'Fries',
  nuggets: 'Nuggets',
  pizza: 'Pizza',
}; // drink and icecream are left out on purpose

export const dinerOrderNote = (s: { customers: readonly NoteCustomer[] }): OrderNoteData => tallyOrders(s.customers, (id) => DINER_NAMES[id as ItemKind] ?? null);

/** Taco Truck and Pizza Place: dishes have names in the data; anything that is not a dish is a drink and is skipped. */
export const dishOrderNote = (s: { customers: readonly NoteCustomer[]; dishDef(id: string): { name: string } | undefined }): OrderNoteData => tallyOrders(s.customers, (id) => s.dishDef(id)?.name ?? null);
