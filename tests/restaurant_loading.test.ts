import { describe, expect, it } from 'vitest';
import { PREFETCH_LEAD_LEVELS, artReadyKey, restaurantsToPrefetch } from '../src/game/artPrefetch';
import { PIZZA_ID, TACO_ID, sceneKeyFor, startRestaurant } from '../src/scenes/restaurantRoute';

const CANDS = [
  { id: TACO_ID, unlockLevel: 10 },
  { id: PIZZA_ID, unlockLevel: 30 },
];

/** Minimal stand-in for a Phaser scene: records which scene start() was asked for. */
function fakeScene(ready: string[]) {
  const started: [string, unknown?][] = [];
  const scene = {
    registry: { get: (k: string) => (ready.map(artReadyKey).includes(k) ? true : undefined) },
    scene: { start: (key: string, data?: unknown) => started.push([key, data]) },
  };
  return { scene: scene as never, started };
}

describe('restaurant loading screen', () => {
  it('routes ids to scenes', () => {
    expect(sceneKeyFor(TACO_ID)).toBe('Taco');
    expect(sceneKeyFor(PIZZA_ID)).toBe('Pizza');
    expect(sceneKeyFor('burger_diner')).toBe('Game');
  });
  it('shows the loading screen for a kitchen whose art is not ready yet', () => {
    const { scene, started } = fakeScene([]);
    startRestaurant(scene, TACO_ID);
    startRestaurant(scene, PIZZA_ID);
    expect(started).toEqual([['RestaurantLoad', { restaurantId: TACO_ID }], ['RestaurantLoad', { restaurantId: PIZZA_ID }]]);
  });
  it('goes straight in once the art is ready', () => {
    const { scene, started } = fakeScene([TACO_ID, PIZZA_ID]);
    startRestaurant(scene, TACO_ID);
    startRestaurant(scene, PIZZA_ID);
    expect(started).toEqual([['Taco', undefined], ['Pizza', undefined]]);
  });
  it('diner restaurants never need the loading screen', () => {
    const { scene, started } = fakeScene([]);
    startRestaurant(scene, 'burger_diner');
    expect(started).toEqual([['Game', { restaurantId: 'burger_diner' }]]);
  });
});

describe('background prefetch choice', () => {
  const none = () => false;
  it('waits until a restaurant is close to opening', () => {
    expect(restaurantsToPrefetch(CANDS, 'burger_diner', 1, none)).toEqual([]);
    expect(restaurantsToPrefetch(CANDS, 'burger_diner', 10 - PREFETCH_LEAD_LEVELS - 1, none)).toEqual([]);
    expect(restaurantsToPrefetch(CANDS, 'burger_diner', 10 - PREFETCH_LEAD_LEVELS, none)).toEqual([TACO_ID]);
  });
  it('never fetches the restaurant being played or one already loaded', () => {
    expect(restaurantsToPrefetch(CANDS, TACO_ID, 40, none)).toEqual([PIZZA_ID]);
    expect(restaurantsToPrefetch(CANDS, 'burger_diner', 40, (id) => id === TACO_ID)).toEqual([PIZZA_ID]);
    expect(restaurantsToPrefetch(CANDS, 'burger_diner', 40, () => true)).toEqual([]);
  });
});
