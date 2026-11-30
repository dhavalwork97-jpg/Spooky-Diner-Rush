/** Picture size inside a customer's order bubble, in art units. The five seats are only ~136 units apart, so the bubble of a three-item order may not grow. */
export const BUBBLE_ICON_SMALL = 40;
export const BUBBLE_ICON_MEDIUM = 48;
export const BUBBLE_ICON_LARGE = 56;
/** Seats are 0.0799 of the 1700-unit art apart. */
export const SEAT_SPACING = 136;

/** Fewer items leave more room: one big picture, two medium ones, three at the old size. */
export function iconSize(items: number): number {
  if (items <= 1) return BUBBLE_ICON_LARGE;
  if (items === 2) return BUBBLE_ICON_MEDIUM;
  return BUBBLE_ICON_SMALL;
}

/** Width of the whole bubble for an order of `items` pictures (matches the drawing code). */
export function bubbleWidth(items: number): number {
  return items * (iconSize(items) + 6) + 10;
}
