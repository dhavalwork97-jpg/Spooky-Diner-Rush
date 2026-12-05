import Phaser from 'phaser';
import assetsJson from '../../data/assets.json';
import restaurantsJson from '../../data/restaurants.json';
import xpJson from '../../data/xp.json';
import upgradesJson from '../../data/upgrades.json';
import careerJson from '../../data/career.json';
import chefJson from '../../data/chef.json';
import storyJson from '../../data/story.json';
import decorJson from '../../data/decor.json';
import recipebookJson from '../../data/recipebook.json';
import restaurantMenuJson from '../../data/restaurant_menu.json';
import { assertValid, validateXp, validateAssets, validateRestaurants, validateUpgrades, validateCareer, validateChef, validateStory, validateDecor, validateRecipeBook, validateRestaurantMenu, type AssetDef, type RestaurantDef } from '../data/validate';
import { CrazyGames } from '../sdk/crazygames';
import { SaveSystem } from '../systems/SaveSystem';
import { buildAllTextures } from '../art/builders';
import { defaultConfig } from '../game/config';
import { CUSTOMER_LOOK_COUNT, CUSTOMER_LOOK_MIN } from '../game/KitchenState';
import { pickStartRestaurant } from '../game/restaurants';
import { defaultIntros, validateIntros } from '../game/intros';
import { defaultChests, validateChests } from '../game/chests';
import { defaultBadges, validateBadges } from '../game/badges';
import { dinerArtRows } from '../views/dinerArt';
import { defaultRegulars, defaultRegularSettings, validateRegulars } from '../game/regulars';
import { validateEvents } from '../game/spooky';
import { chooseFirstScene, coverScale } from '../game/startup';
import { pageQuery } from '../build/debugTools';

export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 698;

/** The owner's cover art, shown while everything loads. A lossless copy of the supplied image; never edited or redrawn. */
const COVER_KEY = 'loading_cover';
const COVER_URL = 'assets/loading/cover.webp';
const BAR = { width: 560, height: 30, bottom: 34, border: 4 };

export class BootScene extends Phaser.Scene {
  private barFill!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('Boot');
  }

  preload(): void {
    // Data is validated before anything is loaded, so bad JSON fails loudly and early.
    assertValid('assets.json', validateAssets(assetsJson));
    assertValid('restaurants.json', validateRestaurants(restaurantsJson));
    assertValid('xp.json', validateXp(xpJson));
    assertValid('upgrades.json', validateUpgrades(upgradesJson));
    assertValid('career.json', validateCareer(careerJson));
    assertValid('chef.json', validateChef(chefJson));
    assertValid('story.json', validateStory(storyJson));
    assertValid('decor.json', validateDecor(decorJson));
    assertValid('restaurant_menu.json', validateRestaurantMenu(restaurantMenuJson, (restaurantsJson as { restaurants: { id: string }[] }).restaurants.map((r) => r.id)));
    assertValid('recipebook.json', validateRecipeBook(recipebookJson, Object.keys(defaultConfig.recipes.items)));
    assertValid('intros.json', validateIntros(defaultIntros, (restaurantsJson as { restaurants: RestaurantDef[] }).restaurants.find((r) => r.id === 'burger_diner')!.zones));
    assertValid('chests.json', validateChests(defaultChests, defaultConfig.decor.items.filter((d) => d.chestOnly).map((d) => d.id)));
    assertValid('regulars.json', validateRegulars(defaultRegulars, defaultRegularSettings, CUSTOMER_LOOK_COUNT, CUSTOMER_LOOK_MIN, Object.fromEntries(Object.entries(defaultConfig.recipes.items).map(([k, v]) => [k, v.unlockLevel]))));
    assertValid('badges.json', validateBadges(defaultBadges, dinerArtRows('badges').map((r) => r.key.replace(/^dx_/, ''))));
    assertValid('events.json', validateEvents(defaultConfig.events.events));
    SaveSystem.load();

    const w = LOGICAL_WIDTH;
    const h = LOGICAL_HEIGHT;
    this.add.rectangle(w / 2, h / 2, w, h, 0x2b1b17).setDepth(-2);
    // The cover is the first file in the queue; it appears behind the progress bar as soon as it has arrived (centred, scaled to cover the screen).
    this.load.once(`filecomplete-image-${COVER_KEY}`, () => {
      const cover = this.add.image(w / 2, h / 2, COVER_KEY).setDepth(-1);
      cover.setScale(coverScale(cover.width, cover.height, w, h));
    });
    this.load.image(COVER_KEY, COVER_URL);

    // Progress bar near the bottom, on a dark pill with a cream edge so it reads against any part of the artwork.
    const innerW = BAR.width - BAR.border * 2;
    const innerH = BAR.height - BAR.border * 2;
    const cy = h - BAR.bottom;
    this.add.rectangle(w / 2, cy, BAR.width + 6, BAR.height + 6, 0x2b1b17, 0.9).setDepth(10);
    this.add.rectangle(w / 2, cy, BAR.width, BAR.height, 0x1f2a44).setStrokeStyle(BAR.border, 0xfff4dc).setDepth(11);
    this.barFill = this.add.rectangle(w / 2 - innerW / 2, cy, 4, innerH, 0xf28c28).setOrigin(0, 0.5).setDepth(12);
    this.load.on('progress', (p: number) => this.barFill.setSize(Math.max(4, innerW * p), innerH));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.textures.exists(COVER_KEY) && this.textures.remove(COVER_KEY)); // the cover is not needed once play starts

    // Art is loaded from the manifest. A missing file is reported, never silently replaced.
    this.load.on('loaderror', (file: Phaser.Loader.File) => console.error(`Missing asset: ${file.key} (${file.url})`));
    for (const a of (assetsJson as { assets: AssetDef[] }).assets) {
      if (a.lazy) continue; // lazy art is loaded when its station unlocks (later milestones)
      if (a.type === 'spritesheet') this.load.spritesheet(a.key, a.file, { frameWidth: a.frameWidth ?? 0, frameHeight: a.frameHeight ?? 0 });
      else if (a.type === 'svg') this.load.svg(a.key, a.file, { width: a.width ?? 128, height: a.height ?? 128 });
      else this.load.image(a.key, a.file);
    }
  }

  create(): void {
    const restaurants = (restaurantsJson as { restaurants: RestaurantDef[] }).restaurants;
    this.registry.set('restaurants', restaurants);
    buildAllTextures(this, defaultConfig);
    const start0 = pickStartRestaurant(restaurants, SaveSystem.data.lastRestaurant, SaveSystem.data.level);
    // Canvas text does not redraw when a font arrives later, so wait for the bundled font (a missing file only delays by the timeout).
    // Every player (new or returning, any build) goes straight from this loading screen into play; ?debug&taco and ?debug&pizza open those kitchens (see src/game/startup.ts).
    const params = pageQuery();
    const next = chooseFirstScene({ debug: params.has('debug'), taco: params.has('taco'), pizza: params.has('pizza') });
    const go = (): void => {
      // Show the bar full for one frame, then hand over (the timer covers a hidden tab where no frame is drawn).
      this.barFill.setSize(BAR.width - BAR.border * 2, BAR.height - BAR.border * 2);
      let started = false;
      const start = (): void => {
        if (started) return;
        started = true;
        CrazyGames.loadingStop();
        void this.scene.start(next, { restaurantId: start0 });
      };
      this.game.events.once(Phaser.Core.Events.POST_RENDER, start);
      window.setTimeout(start, 120);
    };
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts) {
      go();
      return;
    }
    let done = false;
    const once = (): void => {
      if (done) return;
      done = true;
      go();
    };
    Promise.all([fonts.load('400 24px Fredoka'), fonts.load('700 24px Fredoka')]).then(once, once);
    window.setTimeout(once, 1500);
  }
}
