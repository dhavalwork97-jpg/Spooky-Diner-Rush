import type Phaser from 'phaser';
import { artReadyKey } from '../game/artPrefetch';

/** Which scene runs which restaurant. One place, so every "pick a restaurant" screen (diner, Taco Truck, Pizza Place) routes the same way. */
export const TACO_ID = 'taco_truck';
export const PIZZA_ID = 'pizza_place';

/** Scene that plays a restaurant. */
export function sceneKeyFor(id: string): 'Taco' | 'Pizza' | 'Game' {
  return id === TACO_ID ? 'Taco' : id === PIZZA_ID ? 'Pizza' : 'Game';
}

/**
 * Open a restaurant. The Taco Truck and Pizza Place load their art on first entry; unless it was already downloaded in the background,
 * a loading screen with a progress bar is shown first, so the game never looks frozen.
 */
export function startRestaurant(scene: Phaser.Scene, id: string): void {
  const key = sceneKeyFor(id);
  if (key !== 'Game' && scene.registry.get(artReadyKey(id)) !== true) {
    scene.scene.start('RestaurantLoad', { restaurantId: id });
    return;
  }
  if (key === 'Game') scene.scene.start('Game', { restaurantId: id });
  else scene.scene.start(key);
}
