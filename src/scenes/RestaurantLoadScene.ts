import Phaser from 'phaser';
import { defaultPizzaConfig } from '../game/pizza/pizzaConfig';
import { coverScale } from '../game/startup';
import { defaultTacoConfig } from '../game/taco/tacoConfig';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './BootScene';
import { markRestaurantArtReady, queueRestaurantArt } from './restaurantArt';
import { PIZZA_ID, TACO_ID, sceneKeyFor } from './restaurantRoute';

const FONT = 'Fredoka, "Baloo 2", system-ui, sans-serif';
const BAR = { width: 560, height: 30, bottom: 34, border: 4 };
/** Never flash the screen for less than this when something did have to load (a flicker reads as a glitch). */
const MIN_VISIBLE_MS = 450;
const THUMBS: Record<string, string> = { [TACO_ID]: 'taco_thumb', [PIZZA_ID]: 'pizza_thumb' };
const NAMES: Record<string, string> = { [TACO_ID]: defaultTacoConfig.restaurant.name, [PIZZA_ID]: defaultPizzaConfig.restaurant.name };

export interface RestaurantLoadData {
  restaurantId: string;
}

/** Shown between two restaurants while the next one's art downloads: its picture, its name and a progress bar. Then it starts the kitchen. */
export class RestaurantLoadScene extends Phaser.Scene {
  private restaurantId = TACO_ID;
  private shownAt = 0;
  private queued = false;
  private failed = false;

  constructor() {
    super('RestaurantLoad');
  }

  init(data: RestaurantLoadData): void {
    this.restaurantId = data?.restaurantId ?? TACO_ID;
    this.failed = false;
  }

  preload(): void {
    const w = LOGICAL_WIDTH;
    const h = LOGICAL_HEIGHT;
    this.shownAt = performance.now(); // real time: the scene clock only moves when a frame is drawn
    this.add.rectangle(w / 2, h / 2, w, h, 0x2b1b17).setDepth(-2);
    const thumb = THUMBS[this.restaurantId];
    if (thumb && this.textures.exists(thumb)) {
      const pic = this.add.image(w / 2, h / 2, thumb).setDepth(-1).setAlpha(0.55);
      pic.setScale(coverScale(pic.width, pic.height, w, h));
    }
    this.add.text(w / 2, h / 2 - 20, `Opening ${NAMES[this.restaurantId] ?? 'the kitchen'}…`, { fontFamily: FONT, fontSize: '56px', color: '#FFF4DC', stroke: '#2B1B17', strokeThickness: 9 }).setOrigin(0.5).setDepth(10);
    this.add.text(w / 2, h / 2 + 44, 'Getting the kitchen ready', { fontFamily: FONT, fontSize: '28px', color: '#F28C28', stroke: '#2B1B17', strokeThickness: 6 }).setOrigin(0.5).setDepth(10);

    const innerW = BAR.width - BAR.border * 2;
    const innerH = BAR.height - BAR.border * 2;
    const cy = h - BAR.bottom;
    this.add.rectangle(w / 2, cy, BAR.width + 6, BAR.height + 6, 0x2b1b17, 0.9).setDepth(10);
    this.add.rectangle(w / 2, cy, BAR.width, BAR.height, 0x1f2a44).setStrokeStyle(BAR.border, 0xfff4dc).setDepth(11);
    const fill = this.add.rectangle(w / 2 - innerW / 2, cy, 4, innerH, 0xf28c28).setOrigin(0, 0.5).setDepth(12);
    this.load.on('progress', (p: number) => fill.setSize(Math.max(4, innerW * p), innerH));
    // A missing file is reported and the kitchen still opens (its own loader retries it), never a stuck screen.
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      this.failed = true;
      console.error(`Missing asset: ${file.key} (${file.url})`);
    });
    queueRestaurantArt(this, this.restaurantId);
    this.queued = this.load.list.size > 0;
  }

  create(): void {
    if (!this.failed) markRestaurantArtReady(this.game, this.restaurantId);
    const key = sceneKeyFor(this.restaurantId);
    let started = false;
    const go = (): void => {
      if (started) return;
      started = true;
      if (key === 'Game') this.scene.start('Game', { restaurantId: this.restaurantId });
      else this.scene.start(key);
    };
    // Nothing to download (already in memory): go on at once. Otherwise keep the screen up for a moment so it does not flicker.
    const wait = this.queued ? Math.max(0, MIN_VISIBLE_MS - (performance.now() - this.shownAt)) : 0;
    if (wait > 0) window.setTimeout(go, wait);
    else go();
  }
}
