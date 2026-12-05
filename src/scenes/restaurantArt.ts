import Phaser from 'phaser';
import { artReadyKey, restaurantsToPrefetch } from '../game/artPrefetch';
import { defaultPizzaConfig } from '../game/pizza/pizzaConfig';
import { PIZZA_WINDOW } from '../game/pizza/pizzaWindow';
import { defaultTacoConfig } from '../game/taco/tacoConfig';
import { TACO_WINDOW } from '../game/taco/tacoWindow';
import { loadPizzaArt } from '../views/PizzaViews';
import { loadTacoArt } from '../views/TacoViews';
import { PIZZA_ID, TACO_ID } from './restaurantRoute';

/** Anything with a Phaser loader: a scene, or a stand-in that carries a separate loader. */
export interface LoaderHost {
  load: Phaser.Loader.LoaderPlugin;
}

const CANDIDATES = [
  { id: TACO_ID, unlockLevel: defaultTacoConfig.restaurant.unlockLevel },
  { id: PIZZA_ID, unlockLevel: defaultPizzaConfig.restaurant.unlockLevel },
];
/** How often to check whether a restaurant is worth downloading (the first check waits this long, so a kitchen's own loading and first orders are not slowed). */
const PREFETCH_DELAY_MS = 6000;
const PREFETCH_PARALLEL_DOWNLOADS = 2;

/** Queue every file a restaurant needs (already loaded files are skipped by the loader). Diner restaurants load at boot and need nothing. */
export function queueRestaurantArt(host: LoaderHost, id: string): void {
  if (id === TACO_ID) {
    const a = defaultTacoConfig.art;
    host.load.image('taco_back', `${a.folder}/${a.back}.webp`);
    host.load.image('taco_front', `${a.folder}/${a.front}.webp`);
    if (TACO_WINDOW.animated !== false) host.load.image(TACO_WINDOW.stillKey, TACO_WINDOW.stillFile);
    loadTacoArt(host as unknown as Phaser.Scene, defaultTacoConfig);
  } else if (id === PIZZA_ID) {
    const a = defaultPizzaConfig.art;
    host.load.image('pizza_back', `${a.folder}/${a.back}.webp`);
    host.load.image('pizza_front', `${a.folder}/${a.front}.webp`);
    if (PIZZA_WINDOW.animated !== false) host.load.image(PIZZA_WINDOW.stillKey, PIZZA_WINDOW.stillFile);
    loadPizzaArt(host as unknown as Phaser.Scene);
  }
}

/** Remember that a restaurant's art is fully loaded (game-wide, survives scene changes). */
export function markRestaurantArtReady(game: Phaser.Game, id: string): void {
  game.registry.set(artReadyKey(id), true);
}

/**
 * Quietly download the art of restaurants the player is about to open, while they play, so switching is instant.
 * Checks every few seconds (the player may reach the level mid-session), uses its own loader (two files at a time) so it
 * never delays the scene's own lazy art, and stops if the scene ends.
 */
export function scheduleRestaurantPrefetch(scene: Phaser.Scene, currentId: string, getLevel: () => number): void {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return; // the player asked their browser to save data
  let busy = false;
  scene.time.addEvent({
    delay: PREFETCH_DELAY_MS,
    loop: true,
    callback: () => {
      if (busy || !scene.sys.isActive()) return;
      const isReady = (id: string): boolean => scene.registry.get(artReadyKey(id)) === true;
      const id = restaurantsToPrefetch(CANDIDATES, currentId, getLevel(), isReady)[0]; // one kitchen at a time
      if (!id) return;
      busy = true;
      const loader = new Phaser.Loader.LoaderPlugin(scene);
      loader.maxParallelDownloads = PREFETCH_PARALLEL_DOWNLOADS;
      let failed = false;
      const stop = (): void => {
        busy = false;
        scene.events.off(Phaser.Scenes.Events.SHUTDOWN, stop);
        loader.destroy();
      };
      loader.on('loaderror', () => (failed = true));
      loader.once('complete', () => {
        // A failed download is not marked ready (and is retried on the next check, or by the loading screen).
        if (!failed) markRestaurantArtReady(scene.game, id);
        stop();
      });
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
      queueRestaurantArt({ load: loader }, id);
      if (loader.list.size === 0) {
        markRestaurantArtReady(scene.game, id); // everything was already in memory
        stop();
        return;
      }
      loader.start();
    },
  });
}
