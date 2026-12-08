import Phaser from 'phaser';
import { pickedOption, slotUnlocked, slotsFor, withChoices } from '../game/choices';
import { DailyGoalPlate } from '../views/DailyGoalPlate';
import { DailyGoalSystem } from '../systems/DailyGoalSystem';
import { NO_PROGRESS } from '../game/dailyGoal';
import { startRestaurant } from './restaurantRoute';
import { scheduleRestaurantPrefetch } from './restaurantArt';
import type { RestaurantDef } from '../data/validate';
import { fitBackground, hitTestZone, logicalToNorm, normToLogical, type BackgroundPlacement, type Rect, type ZoneDef } from '../kitchen/zones';
import { handleStationTap, registerStationHandler, clearStationHandlers, type TapPoint } from '../kitchen/stationHandlers';
import { animGuard, fade, pop, shake } from '../anim/helpers';
import { ParticlePool } from '../anim/ParticlePool';
import { Atmosphere } from '../anim/atmosphere';
import { SaveSystem, type SaveData } from '../systems/SaveSystem';
import { AdBreakController, DebugSaveGuard, handleSceneBlur, isPortraitBlocked, shouldTickSimulation, type AdHost } from '../systems/SceneLifecycle';
import { LocalAnalytics } from '../telemetry/LocalAnalytics';
import { loadLazyImages } from '../views/lazyArt';
import { canBuy, modsFor } from '../game/shop';
import { titleEarnedAt } from '../game/career';
import { localDateKey } from '../game/extras';
import { ChefTalk } from '../game/chef';
import { dueStory, seenAfter } from '../game/story';
import type { RestaurantSelectData } from './RestaurantSelectScene';
import { ownedDecor, withDecorPerks } from '../game/decor';
import { decorKey } from '../art/builders';
import { makeRng } from '../game/rng';
import { ChefBubble } from '../views/ChefBubble';
import { MenuButtons, type MenuKind } from '../views/MenuButtons';
import { MuteButton } from '../views/MuteButton';
import { OrderNote } from '../views/OrderNote';
import { CORNER_NOTE, dinerOrderNote } from '../game/orderNote';
import { arcTo, flyCoins } from '../anim/fly';
import { audio } from '../systems/AudioSystem';
import { RoomFx } from '../anim/roomFx';
import { CrazyGames } from '../sdk/crazygames';
import { ads, adSdk } from '../ads';
import { KitchenState, type GameEvent } from '../game/KitchenState';
import { isBurgerKind, levelDef, type DecorDef, type EventDef } from '../game/config';
import { nextHint, tutorialActive } from '../game/tutorial';
import { hasSavedProgress } from '../game/startup';
import { LOGIN_FROM_LEVEL, checkLogin, tomorrowReward } from '../game/loginBonus';
import { GoalTracker, goalsUnlocked, toGoalEvent, type GoalEnv } from '../game/goals';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './BootScene';
import { laneSpan } from '../kitchen/grab';
import { BURNERS, COLD, COLD_BASE_W, COLD_LANE_DX, FRY_FROM, ICE, ICE_BASE_W, ICE_LANE_DX, Layout, SLOTS, SRC_H, SRC_W, VAT_FOOD_W, VATS } from '../views/layout';
import { StationViews } from '../views/StationViews';
import { StockViews } from '../views/StockViews';
import { PourViews, loadColdDrinkArt, loadIceCreamArt } from '../views/PourViews';
import { loadOvenSheet } from '../views/OvenDoor';
import { ItemView } from '../views/ItemView';
import { CustomerView } from '../views/CustomerView';
import { GoalBanner, Hud } from '../views/Hud';
import { EventBanner, LevelUpCard, Overlay, Toast, StoryCard } from '../views/Popups';
import { TutorialHand } from '../views/TutorialHand';
import { IntroCard, IntroGlow } from '../views/IntroViews';
import { ChestCard } from '../views/ChestViews';
import { defaultChests, dueChests, openedAfter } from '../game/chests';
import { BatFlyers } from '../views/BatViews';
import { dxKey, hasDinerArt, loadDinerArt } from '../views/dinerArt';
import { loadGhostLooks } from '../views/ghostArt';
import { levelUpHints } from '../game/nextUnlock';
import { defaultBadges, newlyEarned, track, type BadgeEvent } from '../game/badges';
import { batSchedule } from '../game/spooky';
import { defaultIntros, dueIntros, introText, seenAfterIntro } from '../game/intros';
import { DEBUG_TOOLS_ENABLED, pageQuery } from '../build/debugTools';

const FONT = 'Fredoka, "Baloo 2", system-ui, sans-serif';
const SAVE_EVERY_MS = 15000;
/** Model seconds of quiet before the chef offers an idle tip. */
const CHEF_IDLE_AFTER = 45;
/** Extra reach (fraction of the kitchen image) for taps that miss every zone. */
const TOUCH_SLOP = 0.025;

interface ZoneView {
  zone: ZoneDef;
  rect: Rect;
  outline: Phaser.GameObjects.Graphics;
}

/**
 * Kitchen scene. The background is static. The KitchenState model owns all gameplay;
 * this scene turns taps into model calls, and turns model events into animation.
 */
/** The first burn of a session shakes the camera once (see the 'burnt' case). */
let burnShaken = false;

export class GameScene extends Phaser.Scene {
  private restaurant!: RestaurantDef;
  private bg!: BackgroundPlacement;
  private layout!: Layout;
  private views: ZoneView[] = [];
  private label!: Phaser.GameObjects.Text;
  private fx!: ParticlePool;
  private atmosphere?: Atmosphere;
  private roomFx?: RoomFx;
  private showAll = false;
  private selectedId: string | null = null;

  private state!: KitchenState;
  private stations!: StationViews;
  private stock!: StockViews;
  private pours!: PourViews;
  private hud!: Hud;
  private orderNote!: OrderNote;
  private goals!: GoalTracker;
  private goalBanner!: GoalBanner;
  private dailyPlate!: DailyGoalPlate;
  /** "Goal complete" messages waiting for a moment with no card on screen. */
  private goalToasts: string[] = [];
  private toast!: Toast;
  private banner!: EventBanner;
  private levelUpCard!: LevelUpCard;
  private chestCard!: ChestCard;
  private overlay!: Overlay;
  private hand!: TutorialHand;
  private introCard!: IntroCard;
  private introGlow!: IntroGlow;
  private bats!: BatFlyers;
  private decorViews = new Map<string, Phaser.GameObjects.Image>();
  private prepTray: Phaser.GameObjects.Image | null = null;
  private decorGlows: Phaser.GameObjects.Ellipse[] = [];
  private earnedSeen = 0;
  private badgeQueue: string[] = [];
  private menuButtons!: MenuButtons;
  private storyCard!: StoryCard;
  private chef!: ChefBubble;
  private chefTalk!: ChefTalk;
  /** Model clock when the chef last spoke, for the idle tip. */
  private chefLastAt = 0;

  private items = new Map<number, ItemView>();
  /** A grab area over each finished cup or cone, keyed `dispenser0`, `icecream1`... */
  private pourItems = new Map<string, ItemView>();
  private selectedPour: string | null = null;
  /** The green tick on the dispenser: a big touch target that picks the first full cup (tap it, then tap the customer). */
  private drinkBadge?: Phaser.GameObjects.Zone;
  private pourIds = 0;
  private custViews = new Map<number, CustomerView>();
  private selectedSlot: number | null = null;
  private paused = false;
  private speed = 1;
  private lastSave = 0;
  private sceneAlive = false;
  private readonly ads = new AdBreakController();
  private readonly debugSave = new DebugSaveGuard<SaveData>();

  constructor() {
    super('Game');
  }

  create(data: { restaurantId?: string }): void {
    this.sceneAlive = true;
    this.prepTray = null;
    this.drinkBadge = undefined;
    this.decorViews.clear();
    this.decorGlows = [];
    this.selectedSlot = null;
    this.selectedPour = null;
    this.paused = false;
    this.adDue = false;
    this.ads.reset();
    this.debugSave.reset();
    const list = this.registry.get('restaurants') as RestaurantDef[];
    this.restaurant = list.find((r) => r.id === data.restaurantId) ?? list[0];

    const { width: iw, height: ih } = this.restaurant.backgroundSize;
    this.bg = fitBackground(LOGICAL_WIDTH, LOGICAL_HEIGHT, iw, ih);
    this.layout = new Layout(this.bg);
    // The haunted room (still, looping video, storms) sits behind the kitchen picture, which is transparent where the room shows.
    this.roomFx = new RoomFx(this, this.bg, { reduced: SaveSystem.reduceMotion(), isBusy: () => this.paused });
    this.add
      .image(this.bg.x, this.bg.y, this.restaurant.background)
      .setOrigin(0, 0)
      .setDisplaySize(this.bg.width, this.bg.height)
      .setName('background');

    const params = pageQuery();
    const debug = params.has('debug');
    if (debug) this.debugSave.capture(SaveSystem.data);
    const save = SaveSystem.data;
    this.state = new KitchenState({ level: save.level, xp: save.xp, coins: save.coins });
    this.earnedSeen = 0;
    this.badgeQueue = [];
    this.badgeToastBusy = false;
    this.state.mods = withChoices(withDecorPerks(modsFor(this.state.cfg.upgrades.upgrades, save.owned), this.state.cfg.decor.items, save.decor), 'diner', save.choices, this.state.level);
    if (debug) {
      const lv = Number(params.get('level'));
      if (lv >= 1) {
        this.state.level = Math.floor(lv);
        this.state.xp = 0;
      }
      const sp = Number(params.get('speed'));
      if (sp > 0) this.speed = Math.min(20, sp);
    }
    LocalAnalytics.startSession(debug || params.has('test') || params.has('testMode'));
    LocalAnalytics.track('restaurant_entered', this.restaurant.id);
    scheduleRestaurantPrefetch(this, this.restaurant.id, () => this.state.level);
    // Optional extras: Mastery badges and today's Daily Special (burger diner only, where this scene runs).
    this.dayKey = localDateKey();
    this.state.enableExtras(save.mastery, this.dayKey, save.specialDay === this.dayKey);

    this.syncDecor();
    this.syncPrepTray();
    this.fx = new ParticlePool(this, 140);
    this.atmosphere = new Atmosphere(this, this.layout);
    this.buildZones();
    this.stock = new StockViews(this, this.layout, this.state.level);
    loadOvenSheet(this); // background load; the oven works without the door art until it arrives
    this.stations = new StationViews(this, this.layout, this.fx, this.state);
    this.pours = new PourViews(this, this.layout);
    loadColdDrinkArt(this); // background load; the code-drawn glass is used until it arrives
    loadIceCreamArt(this); // background load; the code-drawn scoop is used until it arrives
    this.hud = new Hud(this, this.state);
    this.toast = new Toast(this, LOGICAL_WIDTH / 2, 300);
    this.banner = new EventBanner(this, 551, 42);
    this.goals = new GoalTracker(Date.now());
    this.goalBanner = new GoalBanner(this);
    this.dailyPlate = new DailyGoalPlate(this);
    this.goalToasts = [];
    this.levelUpCard = new LevelUpCard(this, this.fx, LOGICAL_WIDTH / 2, 330, () => this.afterLevelUpCards());
    this.chestCard = new ChestCard(this, this.fx, LOGICAL_WIDTH / 2, 360);
    this.introCard = new IntroCard(this, LOGICAL_WIDTH / 2, 300);
    this.introGlow = new IntroGlow(this);
    this.bats = new BatFlyers(this, LOGICAL_WIDTH, (x, y) => this.tapBat(x, y));
    this.prepareDinerArt();
    this.overlay = new Overlay(this, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    this.hand = new TutorialHand(this);
    this.storyCard = new StoryCard(this, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    this.chef = new ChefBubble(this, this.layout);
    this.claimMissedChests();
    this.applyLoginBonus();
    this.chefTalk = new ChefTalk(this.state.cfg.chef, makeRng(Date.now()));
    new MuteButton(this);
    this.orderNote = new OrderNote(this, CORNER_NOTE.x, CORNER_NOTE.y, () => dinerOrderNote(this.state), 'left', true);
    this.menuButtons = new MenuButtons(this, (k: MenuKind) => (k === 'shop' ? this.openShop() : k === 'book' ? this.openRecipeBook() : this.openRestaurants()), this.state.level > SaveSystem.data.recipeBookSeenLevel);
    this.updateShopBadge();

    this.label = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '24px', color: '#FFF4DC', stroke: '#2B1B17', strokeThickness: 5 })
      .setOrigin(0.5, 1)
      .setDepth(901)
      .setAlpha(0);

    this.registerHandlers();

    // One scene-level handler resolves a tap to at most one zone. Taps that land on an
    // interactive object (item, customer, button) belong to that object, not to a zone.
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('dragstart', this.onDragStart, this);
    this.input.on('drag', this.onDrag, this);
    this.input.on('dragend', this.onDragEnd, this);
    this.input.keyboard?.on('keydown-Z', this.toggleZones, this);
    this.input.keyboard?.on('keydown-B', this.openShop, this);
    this.input.keyboard?.on('keydown-R', this.openRecipeBook, this);
    this.input.keyboard?.on('keydown-T', this.openRestaurants, this);
    this.setShowAll(params.has('zones'));

    this.game.events.on(Phaser.Core.Events.BLUR, this.onBlur, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    CrazyGames.gameplayStart();
    this.lastSave = performance.now();

    // Test hook for the browser test scripts; not present in the CrazyGames build.
    if (DEBUG_TOOLS_ENABLED) (window as unknown as { __chefRush?: unknown }).__chefRush = {
      scene: this,
      state: this.state,
      zones: () => this.views.map((v) => ({ id: v.zone.id, station: v.zone.station, rect: v.rect })),
      selected: () => this.selectedId,
      orderNote: () => ({ open: this.orderNote.isOpen, lines: this.orderNote.lines }),
      toast: () => (this.toast.visible ? this.toast.message : ''),
      items: () => [...this.items.entries()].map(([slot, v]) => ({ slot, kind: v.kind, x: v.x, y: v.y })),
      customers: () => [...this.custViews.values()].map((v) => ({ id: v.id, ...v.center })),
      overlayVisible: () => this.overlay.visible,
      banner: () => (this.banner.visible ? this.banner.text : ''),
      goal: () => ({ current: this.goals.current, shown: this.goalBanner.visible ? this.goalBanner.text : '', completed: this.goals.completed }),
      startEvent: (id: string) => {
        const def = this.state.cfg.events.events.find((e) => e.id === id);
        if (def) this.state.startEvent(def);
      },
      spawn: (type: string) => this.state.spawnCustomer(type),
      atmosphere: () => this.atmosphere?.live,
      levelCardVisible: () => this.levelUpCard.isShowing,
      bats: () => ({ flying: this.bats.flying, positions: this.bats.positions(), look: this.atmosphere?.eventLook ?? 'none' }),
      chest: () => ({ showing: this.chestCard.isShowing, opened: this.chestCard.opened, tap: () => this.chestCard.tap(), opens: [...SaveSystem.data.chestsOpened] }),
      intro: () => ({ text: this.introCard.visible ? this.introCard.message : '', glowing: this.introGlow.active }),
      chef: () => this.chef.text,
      story: () => this.storyCard.id,
      ovenDoor: (i = 0) => this.stations.doorState(i),
      decor: () => [...this.decorViews.keys()],
      menuButtons: () => this.menuButtons.positions(),
      menuOpen: () => this.menuButtons.isOpen,
      openShop: () => this.openShop(),
      openRecipeBook: () => this.openRecipeBook(),
      openRestaurants: () => this.openRestaurants(),
      chefSay: (trigger: string) => this.sayChef(this.chefTalk.say(trigger, this.state.clock)),
      slotPos: (i: number) => ({ x: this.layout.x(SLOTS[i][0]), y: this.layout.y(SLOTS[i][1]) }),
      vatPos: (i: number) => this.stations.vatPos(i),
      burnerPos: (i: number) => this.stations.burnerPos(i),
    };
  }

  // ---------------------------------------------------------------- zones

  private buildZones(): void {
    for (const zone of this.restaurant.zones) {
      const rect = normToLogical(zone, this.bg);
      const outline = this.add.graphics().setDepth(800).setVisible(false);
      outline.lineStyle(3, 0xfff4dc, 0.9).strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, 12);
      this.views.push({ zone, rect, outline });
    }
  }

  private toggleZones(): void {
    this.setShowAll(!this.showAll);
  }

  private setShowAll(on: boolean): void {
    this.showAll = on;
    for (const v of this.views) v.outline.setVisible(on);
  }

  private nearest(points: [number, number][], count: number, pt: TapPoint): number {
    const px = pt.nx * SRC_W;
    const py = pt.ny * SRC_H;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < Math.min(count, points.length); i++) {
      const d = (points[i][0] - px) ** 2 + (points[i][1] - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private registerHandlers(): void {
    clearStationHandlers();
    registerStationHandler('fryer', (_z, pt) => {
      this.state.tapFryer(this.nearest(VATS, this.state.vats.length, pt));
      return '';
    });
    registerStationHandler('grill', (_z, pt) => {
      this.state.tapGrill(this.nearest(BURNERS, this.state.burners.length, pt));
      return '';
    });
    registerStationHandler('fries_bin', () => {
      this.state.startFry();
      return '';
    });
    registerStationHandler('nuggets_bin', () => {
      this.state.startFry('nuggets');
      return '';
    });
    registerStationHandler('dough', () => {
      this.state.startPizza();
      return '';
    });
    registerStationHandler('oven', () => {
      this.state.tapOven(0);
      return '';
    });
    registerStationHandler('patty_tray', () => {
      this.state.startPatty();
      return '';
    });
    registerStationHandler('drinks', () => {
      this.state.tapDrinks();
      return '';
    });
    registerStationHandler('ice_cream', () => {
      this.state.tapIceCream();
      return '';
    });
    registerStationHandler('buns', () => {
      this.state.tapBuns();
      return '';
    });
    registerStationHandler('lettuce', () => {
      this.state.tapTopping('lettuce');
      return '';
    });
    registerStationHandler('tomato', () => {
      this.state.tapTopping('tomato');
      return '';
    });
    registerStationHandler('cheese', () => {
      this.state.tapTopping('cheese');
      return '';
    });
    registerStationHandler('onion', () => {
      this.state.tapTopping('onion');
      return '';
    });
    registerStationHandler('pickle', () => {
      this.state.tapTopping('pickle');
      return '';
    });
    registerStationHandler('side_plate', () => '');
    registerStationHandler('trash', () => {
      const slot = this.selectedSlot ?? undefined;
      this.setSelectedSlot(null);
      this.state.tapTrash(slot);
      return '';
    });
    // The plate counter itself does nothing: items on it are the interactive objects.
    registerStationHandler('assembly', () => '');
  }

  private onPointerDown(pointer: Phaser.Input.Pointer, over: unknown[]): void {
    audio.unlock();
    audio.startMusic();
    audio.startAmbience();
    if (over.length > 0 || this.paused || isPortraitBlocked(window.innerWidth, window.innerHeight)) return;
    const n = logicalToNorm(pointer.worldX, pointer.worldY, this.bg);
    const zone = hitTestZone(this.restaurant.zones, n.x, n.y, TOUCH_SLOP);
    if (!zone) {
      this.setSelectedSlot(null);
      return;
    }
    this.selectZone(zone, { nx: n.x, ny: n.y });
  }

  private selectZone(zone: ZoneDef, pt: TapPoint): void {
    this.introGlow.tapped(zone.id);
    const view = this.views.find((v) => v.zone.id === zone.id);
    if (!view) return;
    this.selectedId = zone.id;
    audio.play('tap');
    const text = handleStationTap(zone, this.state.level, pt);
    const { x, y, width } = view.rect;

    // No box is drawn around the tapped zone any more (it looked like a stray outline); the tap sound and the label below remain.
    if (text) {
      this.label.setText(text).setPosition(x + width / 2, Math.max(y - 4, 30)).setAlpha(1).setScale(1);
      pop(this, this.label, 'label', 1.15, 180);
      this.time.delayedCall(900, () => {
        if (this.selectedId === zone.id) fade(this, this.label, 0, 200, 'label');
      });
    }
  }

  // ---------------------------------------------------------------- selection and dragging

  private setSelectedSlot(slot: number | null): void {
    this.selectedSlot = slot;
    this.items.forEach((v, i) => v.setSelected(i === slot));
    if (slot !== null) this.setSelectedPour(null);
  }

  private setSelectedPour(key: string | null): void {
    this.selectedPour = key;
    this.pourItems.forEach((v, k) => v.setSelected(k === key));
    if (key !== null && this.selectedSlot !== null) this.setSelectedSlot(null);
  }

  /** Keep one grab area over every finished cup and cone; the model decides which ones are ready. */
  private syncPourItems(): void {
    const lanes: { from: 'dispenser' | 'icecream'; n: number }[] = [
      { from: 'dispenser', n: this.state.spouts.length },
      { from: 'icecream', n: this.state.cones.length },
    ];
    const live = new Set<string>();
    for (const { from, n } of lanes) {
      const ready = Array.from({ length: n }, (_, i) => this.state.pourReady(from, i));
      const sig = ready.map((r) => (r ? '1' : '0')).join('');
      const pos = Array.from({ length: n }, (_, i) => (from === 'dispenser' ? this.pours.dispenserPos(i) : this.pours.conePos(i)));
      const kind = from === 'dispenser' ? 'drink' : 'icecream';
      const pitch = this.layout.s(from === 'dispenser' ? (COLD_LANE_DX.right * COLD.w) / COLD_BASE_W : (ICE_LANE_DX.right * ICE.w) / ICE_BASE_W);
      for (let i = 0; i < n; i++) {
        if (!ready[i]) continue;
        const key = `${from}${i}`;
        live.add(key);
        const old = this.pourItems.get(key);
        // The grab span depends on which neighbours are ready, so build it again when that changes (never while it is held or flying).
        if (old && (old.pourSig === sig || old.dragging || old.leaving)) continue;
        if (old) {
          this.pourItems.delete(key);
          if (this.selectedPour === key) this.selectedPour = null;
          old.destroy();
        }
        // Wide: its own lane plus free neighbour lanes. Tall: a cone's area reaches down over its progress ring.
        const span = laneSpan(pos.map((p) => p.x), ready, i, pitch);
        const down = from === 'icecream' ? this.layout.s(34) : this.layout.s(8);
        const cx = pos[i].x + (span.left + span.right) / 2;
        const v = new ItemView(this, cx, pos[i].y + down, 100000 + this.pourIds++, kind, -1, this.layout.s(kind === 'drink' ? 100 : 104), { w: span.right - span.left, h: this.layout.s(from === 'icecream' ? 150 : 120) });
        v.source = { from, index: i };
        v.pourSig = sig;
        v.showFries();
        v.setProxy(true);
        this.pourItems.set(key, v);
      }
    }
    // The tick on the dispenser works as a handle while a full cup waits.
    if (!this.drinkBadge) {
      const r = this.pours.ringPos('drink');
      const z = this.add.zone(r.x, r.y, this.layout.s(110), this.layout.s(110)).setDepth(900).setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => {
        audio.unlock();
        const i = this.state.spouts.findIndex((_, n) => this.state.pourReady('dispenser', n));
        if (i >= 0) this.setSelectedPour(this.selectedPour === `dispenser${i}` ? null : `dispenser${i}`);
      });
      this.drinkBadge = z;
    }
    if (this.drinkBadge.input) this.drinkBadge.input.enabled = this.state.spouts.some((_, n) => this.state.pourReady('dispenser', n));
    for (const [key, v] of this.pourItems) {
      if (live.has(key) || v.leaving) continue;
      this.pourItems.delete(key);
      if (this.selectedPour === key) this.selectedPour = null;
      v.destroy();
    }
  }

  private customerAt(x: number, y: number): CustomerView | null {
    for (const c of this.custViews.values()) if (c.hitRect.contains(x, y)) return c;
    return null;
  }

  private onDragStart(_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject): void {
    if (!(obj instanceof ItemView) || obj.leaving) return;
    obj.setDragging(true);
    audio.play('tap');
  }

  private onDrag(_pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject, dragX: number, dragY: number): void {
    if (!(obj instanceof ItemView)) return;
    obj.setPosition(dragX, dragY);
    // Nothing is drawn on the customer under the item (no box or outline); the drop target is found again when the item is released.
  }

  private onDragEnd(pointer: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject): void {
    if (!(obj instanceof ItemView)) return;
    obj.setDragging(false);
    const moved = Phaser.Math.Distance.Between(pointer.downX, pointer.downY, pointer.upX, pointer.upY);
    const src = obj.source;
    if (src) {
      const key = `${src.from}${src.index}`;
      if (moved < 10) {
        obj.setPosition(obj.home.x, obj.home.y);
        this.setSelectedPour(this.selectedPour === key ? null : key);
        return;
      }
      const target = this.customerAt(pointer.worldX, pointer.worldY);
      if (!target || !this.state.serveFromPour(src.from, src.index, target.id)) this.snapBack(obj);
      return;
    }
    if (moved < 10) {
      // a tap: select this item, then tap a customer to serve it (tap-to-serve)
      obj.setPosition(obj.home.x, obj.home.y);
      this.setSelectedSlot(this.selectedSlot === obj.slotIndex ? null : obj.slotIndex);
      return;
    }
    const cust = this.customerAt(pointer.worldX, pointer.worldY);
    if (cust) {
      if (!this.state.serve(obj.slotIndex, cust.id)) this.snapBack(obj);
    } else {
      this.snapBack(obj);
    }
  }

  private snapBack(obj: ItemView): void {
    if (obj.source) obj.reveal();
    this.tweens.add({
      targets: obj,
      x: obj.home.x,
      y: obj.home.y,
      duration: SaveSystem.reduceMotion() ? 0 : 140,
      ease: 'Quad.Out',
      onComplete: () => {
        if (obj.source) obj.setProxy(true);
        shake(this, obj, `item${obj.itemId}`, 5, 200);
      },
    });
    audio.play('wrong');
  }

  private onCustomerTap(id: number): void {
    audio.unlock();
    if (this.selectedPour !== null) {
      const v = this.pourItems.get(this.selectedPour);
      this.setSelectedPour(null);
      if (v?.source) this.state.serveFromPour(v.source.from, v.source.index, id);
      return;
    }
    if (this.selectedSlot === null) return;
    const slot = this.selectedSlot;
    this.setSelectedSlot(null);
    this.state.serve(slot, id);
  }

  // ---------------------------------------------------------------- events

  private arc(obj: Phaser.GameObjects.Components.Transform, to: { x: number; y: number }, ms: number, height: number, done?: () => void): void {
    arcTo(this, obj, to, ms, height, done);
  }

  private slotPos(i: number): { x: number; y: number } {
    return { x: this.layout.x(SLOTS[i][0]), y: this.layout.y(SLOTS[i][1]) - 6 };
  }

  private makeItem(slotIndex: number, at?: { x: number; y: number }): ItemView | null {
    const slot = this.state.slots[slotIndex];
    if (!slot.item) return null;
    const home = this.slotPos(slotIndex);
    const v = new ItemView(this, at?.x ?? home.x, at?.y ?? home.y, slot.item.id, slot.item.kind, slotIndex, this.layout.s(isBurgerKind(slot.item.kind) ? 62 : slot.item.kind === 'pizza' ? 112 : slot.item.kind === 'icecream' ? 104 : slot.item.kind === 'drink' ? 100 : 70));
    v.home = home;
    this.items.set(slotIndex, v);
    return v;
  }

  private handle(e: GameEvent): void {
    this.countGoal(e);
    this.sayChef(this.chefTalk.onEvent(e, this.state.clock));
    switch (e.type) {
      case 'fryStart': {
        audio.play('pop');
        // Raw fries or nuggets hop from the bin into the vat, then cook there.
        // The food leaves from the pile painted in the basket, so it starts exactly where the player sees it.
        const pile = FRY_FROM[e.kind === 'nuggets' ? 'nuggets' : 'fries'];
        const bin = { x: this.layout.x(pile[0]), y: this.layout.y(pile[1]) };
        const to = this.stations.vatPos(e.vat);
        if (bin && !SaveSystem.reduceMotion()) {
          this.stations.holdVat(e.vat, 380, this.game.loop.time);
          const raw = this.add.image(bin.x, bin.y, `${e.kind}_raw`).setDepth(650);
          raw.setScale(this.layout.s(VAT_FOOD_W[e.kind === 'nuggets' ? 'nuggets' : 'fries']) / raw.width);
          this.arc(raw, to, 360, 50, () => {
            raw.destroy();
            this.fx.burst(to.x, to.y, 0xfff1b8, 6, 30, 350);
            audio.play('drop');
          });
        }
        break;
      }
      case 'ovenStart': {
        audio.play('pop');
        // A raw pizza slides from the dough bases into the oven.
        const from = this.zoneCenter('dough');
        const to = this.stations.ovenLoadPos(e.oven);
        if (from && !SaveSystem.reduceMotion()) {
          this.stations.holdOven(e.oven, 400, this.game.loop.time);
          const raw = this.add.image(from.x, from.y, 'pizza_raw').setDepth(650);
          raw.setScale(this.layout.s(160) / raw.width);
          this.arc(raw, to, 380, 40, () => {
            raw.destroy();
            audio.play('drop');
          });
        }
        break;
      }
      case 'drinkStart':
      case 'coneStart':
        audio.play('pop');
        break;
      case 'drinkPhase':
      case 'conePhase':
        if (e.phase === 'ready') {
          audio.play('ding');
          const at = e.type === 'drinkPhase' ? this.pours.ringPos('drink') : this.pours.coneRingPos(e.machine);
          this.fx.burst(at.x, at.y, 0xffffff, 6, 26, 320);
        }
        break;
      case 'melted': {
        this.pours.melt(e.machine);
        const at = this.pours.conePos(e.machine);
        this.fx.burst(at.x, at.y, 0xf7b6c8, 8, 30, 420);
        this.floatText(at.x, at.y - 24, 'Melted', '#FFF4DC');
        break;
      }
      case 'ovenPhase':
        if (e.phase === 'ready') {
          audio.play('ding');
          this.stations.readyBounce('oven', e.oven);
        }
        break;
      case 'pattyStart': {
        audio.play('pop');
        // A raw patty hops from the tray onto the grill.
        const tray = this.zoneCenter('patty_tray');
        const to = this.stations.burnerPos(e.burner);
        if (tray && !SaveSystem.reduceMotion()) {
          this.stations.holdBurner(e.burner, 360, this.game.loop.time);
          const raw = this.add.image(tray.x, tray.y, 'patty_raw').setDepth(650);
          raw.setScale(this.layout.s(120) / raw.width);
          this.arc(raw, to, 340, 50, () => {
            raw.destroy();
            this.fx.burst(to.x, to.y, 0xffffff, 5, 26, 300);
            audio.play('drop');
          });
        }
        break;
      }
      case 'fryPhase':
        if (e.phase === 'ready') {
          audio.play('ding');
          this.stations.readyBounce('vat', e.vat);
        }
        break;
      case 'pattyPhase':
        if (e.phase === 'ready') {
          audio.play('ding');
          this.stations.readyBounce('burner', e.burner);
        }
        break;
      case 'pattyFlip':
        this.stations.flip(e.burner);
        audio.play('pop');
        break;
      case 'burnt':
        this.badgeEvent({ type: 'burn' });
        if (!burnShaken && !SaveSystem.reduceMotion()) {
          burnShaken = true; // the very first burn of a session gets one small camera shake, never again, never under reduced motion
          this.cameras.main.shake(160, 0.003);
        }
        this.stations.burntPuff(e.where, e.index);
        audio.play('burn');
        this.toast.show('Burnt! Tap to throw it away');
        break;
      case 'collect': {
        const from = e.from === 'fryer' ? this.stations.vatPos(e.index) : this.stations.ovenPos(e.index);
        const v = this.makeItem(e.slot, from);
        if (v) {
          v.showFries();
          v.setScale(0.6);
          this.arc(v, v.home, 340, 40, () => {
            v.setScale(1);
            audio.play('drop');
          });
          this.tweens.add({ targets: v, scale: 1, duration: 340 });
        }
        break;
      }
      case 'buildStart': {
        const v = this.makeItem(e.slot);
        v?.syncLayers(this.state.slots[e.slot].item?.placed ?? [], true, true);
        break;
      }
      case 'layerAdded':
      case 'burgerDone': {
        const it = this.state.slots[e.slot].item;
        if (it) this.items.get(e.slot)?.syncLayers(it.placed, it.building, true);
        break;
      }
      case 'discard':
        if (e.where === 'slot' || e.where === 'build') {
          const v = this.items.get(e.index);
          if (v) this.removeItem(e.index, true);
        }
        audio.play('wrong');
        break;
      case 'arrive': {
        const c = this.state.customers.find((x) => x.id === e.customer);
        if (c && !this.custViews.has(c.id)) this.addCustomer(c.id);
        if (c?.regular) this.sayChef(this.chefTalk.say('regular', this.state.clock));
        audio.play('pop');
        break;
      }
      case 'deliver': {
        const key = e.from ? `${e.from}${e.index}` : null;
        const v = key ? this.pourItems.get(key) : this.items.get(e.slot);
        if (key) {
          this.pourItems.delete(key);
          if (this.selectedPour === key) this.setSelectedPour(null);
          v?.setProxy(false);
        }
        const cv = this.custViews.get(e.customer);
        if (v) {
          this.items.delete(e.slot);
          v.leaving = true;
          v.setDragging(false);
          if (!key && this.selectedSlot === e.slot) this.setSelectedSlot(null);
          const target = cv ? cv.center : v.home;
          this.arc(v, target, 260, 20, () => v.destroy());
          this.tweens.add({ targets: v, scale: 0.4, alpha: 0.2, duration: 260 });
        }
        audio.play('pop');
        break;
      }
      case 'wrongDrop': {
        this.toast.show('That is not what they ordered');
        if (e.customer !== null) this.custViews.get(e.customer)?.shake();
        break;
      }
      case 'comboChanged':
        this.hud.comboPop(e.combo);
        if (e.broken) {
          audio.play('wrong');
          if (!this.state.event) this.atmosphere?.setEventLook('none');
        } else if (e.fever) {
          audio.play('levelUp');
          this.toast.show('Haunted Fever! +15% cook speed');
          if (!this.state.event) this.atmosphere?.setEventLook('lights');
        }
        else if (e.combo >= 3) audio.play('ding');
        break;
      case 'perfectCook': {
        const at = e.where === 'vat' ? this.stations.vatPos(e.index) : e.where === 'oven' ? this.stations.ovenPos(e.index) : this.stations.burnerPos(e.index);
        this.fx.burst(at.x, at.y, 0xf6c445, 8, 36, 420);
        this.floatText(at.x, at.y - 26, 'Perfect!', '#F6C445');
        break;
      }
      case 'eventStart':
        this.banner.show(e.name, e.duration);
        audio.play('ding');
        if (this.state.event) this.startEventFx(this.state.event.def);
        break;
      case 'eventEnd':
        this.banner.hide();
        this.endEventFx();
        break;
      case 'batCaught':
        this.badgeEvent({ type: 'bat' });
        this.onBatCaught(e.coins);
        break;
      case 'partyArrive': {
        // Three ghosts walk in together: a short cheer over the seats, nothing that blocks play.
        const at = e.ids.map((id) => this.custViews.get(id)?.center).filter((c): c is { x: number; y: number } => !!c);
        const cx = at.length ? at.reduce((n, c) => n + c.x, 0) / at.length : LOGICAL_WIDTH / 2;
        this.floatText(cx, 200, 'Party!', '#F6C445');
        if (!SaveSystem.reduceMotion()) this.fx.burst(cx, 230, 0xf6c445, 12, 70, 600);
        audio.play('party');
        break;
      }
      case 'partyDone':
        this.badgeEvent({ type: 'party' });
        this.toast.show(`Party bonus +${e.bonus} coins`);
        this.floatText(LOGICAL_WIDTH / 2, 210, `+${e.bonus}`, '#F6C445');
        this.flyCoins({ x: LOGICAL_WIDTH / 2, y: 230 }, Math.min(8, 3 + Math.floor(e.bonus / 20)));
        audio.play('coin');
        break;
      case 'streakBonus':
        this.toast.show(`Streak bonus +${e.xp} XP`);
        audio.play('ding');
        break;
      case 'orderDone': {
        {
          const bonus = DailyGoalSystem.record('burger_diner');
          if (bonus > 0) {
            this.state.awardBonus(bonus);
            this.toast.show(`Daily goal complete! +${bonus} coins${this.comeBackLine()}`);
          }
        }
        this.badgeEvent({ type: 'serve', rush: e.rush, atMaxCombo: e.combo >= this.state.cfg.combo.maxCombo, duringMoon: this.state.event?.def.id === 'full_moon', regular: !!e.regular });
        const cv = this.custViews.get(e.customer);
        this.flyCoins(cv?.center ?? { x: 640, y: 150 }, Math.min(6, 2 + Math.floor(e.coins / 10)));
        if (cv) {
          const at = { x: cv.center.x + 78, y: cv.center.y - 8 };
          if (e.rush) this.floatText(at.x, at.y, 'Rush!', '#FF6B5A');
          if (e.combo >= 2) this.floatText(at.x, at.y - 26, `Combo x${e.combo}`, '#F6C445');
          if (e.tip > 0) this.floatText(at.x, at.y + 24, `+${e.tip} tip`, '#9BE37A');
        }
        audio.play('coin');
        this.updateShopBadge();
        this.saveNow();
        break;
      }
      case 'masteryUp': {
        this.badgeEvent({ type: 'mastery' });
        const name = this.state.cfg.recipes.items[e.item].name;
        this.toast.show(`${e.tier} badge: ${name} +${e.coins} coins`);
        audio.play('ding');
        this.flyCoins({ x: 640, y: 150 }, 4);
        this.saveNow();
        break;
      }
      case 'specialDone': {
        const cv = this.custViews.get(e.customer);
        const at = cv ? { x: cv.center.x + 78, y: cv.center.y - 60 } : { x: 640, y: 120 };
        this.floatText(at.x, at.y, `Special! +${e.bonus}`, '#F6C445');
        audio.play('ding');
        this.saveNow();
        break;
      }
      case 'angryLeave':
        audio.play('wrong');
        this.cameras.main.shake(SaveSystem.reduceMotion() ? 0 : 120, 0.002);
        break;
      case 'leave': {
        const cv = this.custViews.get(e.customer);
        if (cv) {
          this.custViews.delete(e.customer);
          cv.leave(() => cv.destroy());
        }
        break;
      }
      case 'levelUp':
        LocalAnalytics.track('level_reached', e.level);
        if (e.level > SaveSystem.data.recipeBookSeenLevel) this.menuButtons.setNewBadge(true);
        this.prepareDinerArt();
        this.syncPrepTray();
        this.hud.badgePop();
        this.levelUpCard.show(e.level, e.coins, e.unlocks, titleEarnedAt(this.state.cfg, e.level)?.title, levelUpHints(this.state.cfg, e.level));
        this.updateShopBadge();
        this.saveNow();
        break;
      case 'closed':
        LocalAnalytics.track('closed', this.restaurant.id);
        this.endEventFx();
        this.setSelectedSlot(null);
        this.hand.hide();
        audio.play('close');
        audio.setSizzle(0);
        CrazyGames.gameplayStop();
        this.overlay.show(
          'Closed',
          'Too many unhappy customers.\nYour level, XP and coins are safe.' + this.comeBackLine(),
          'Reopen',
          () => this.breakAd(() => this.state.reopen()),
          ads.canShowRewarded() ? { label: 'Watch an ad: reopen at full reputation', onPress: () => this.reviveWithAd() } : undefined,
        );
        break;
      case 'reopened':
        LocalAnalytics.track('reopened', this.restaurant.id);
        this.banner.hide();
        this.endEventFx();
        this.items.forEach((v) => v.destroy());
        this.items.clear();
        this.pourItems.forEach((v) => v.destroy());
        this.pourItems.clear();
        this.selectedPour = null;
        this.custViews.forEach((c) => c.destroy());
        this.custViews.clear();
        this.overlay.hide();
        CrazyGames.gameplayStart();
        break;
      case 'invalid':
        this.toast.show(e.message);
        audio.play('wrong');
        break;
    }
  }

  /** Show the story card due at this level, once. Waits for the level-up card, overlays and pauses. */
  private maybeShowStory(): void {
    if (this.paused || this.state.closed || this.overlay.visible || this.storyCard.isShowing || this.levelUpCard.isShowing) return;
    const card = dueStory(this.state.cfg, this.state.level, SaveSystem.data.seenStory);
    if (!card) return;
    SaveSystem.data.seenStory = seenAfter(this.state.cfg, SaveSystem.data.seenStory, card);
    this.saveNow();
    this.chef.hide();
    this.chef.setChefVisible(false);
    this.setSelectedSlot(null);
    this.storyCard.show(card, () => this.chef.setChefVisible(true));
  }

  /** From Lv 10 the toppings tray (cheese, onions, pickles) sits on the Prep station, over the old mixing tray. The three tap zones are cut from this picture (data/restaurants.json). */
  private syncPrepTray(): void {
    // The replacement toppings tray is part of the starting kitchen art, even though its ingredients unlock later.
    if (this.prepTray || !this.textures.exists('prep_toppings_tray')) return;
    // Centre (0.4065, 0.568) and width 0.0923 of the kitchen picture: sits on the steel plate, covers the old pink tray, leaves the teal bowl above it.
    const img = this.add.image(this.layout.x(0.4065 * SRC_W), this.layout.y(0.568 * SRC_H), 'prep_toppings_tray').setDepth(60);
    this.layout.fit(img, 0.0923 * SRC_W);
    this.prepTray = img;
  }

  /** Draw owned decor. Cosmetic images sit above the background and below customers (depth 100). */
  private syncDecor(): void {
    for (const d of ownedDecor(this.state.cfg.decor.items, SaveSystem.data.decor)) {
      if (this.decorViews.has(d.id)) continue;
      if (d.art && !hasDinerArt(this, d.art)) continue; // supplied art is still loading: drawn once it is ready (never a placeholder)
      const img = this.add.image(this.layout.x(d.x), this.layout.y(d.y), d.art ? dxKey(d.art) : decorKey(d.id)).setOrigin(0, 0).setDepth(100).setName(`decor_${d.id}`);
      this.layout.fit(img, d.width);
      if (d.art) {
        img.setDepth(250); // supplied art sits above the night grade (249) so its colours stay true, and below the customers (299+)
        this.addDecorGlow(d, img);
      }
      this.decorViews.set(d.id, img);
    }
  }

  /** Soft additive glow drawn in code for the candle flames and the green lantern. Static (it never moves), so reduced motion needs nothing special. */
  private addDecorGlow(d: DecorDef, img: Phaser.GameObjects.Image): void {
    const spots: { fx: number; fy: number; r: number; color: number; alpha: number }[] =
      d.id === 'candle_string'
        ? [[0.1, 0.33], [0.25, 0.55], [0.42, 0.65], [0.58, 0.65], [0.75, 0.55], [0.9, 0.33]].map(([fx, fy]) => ({ fx, fy, r: 0.075, color: 0xffc766, alpha: 0.22 }))
        : d.id === 'lucky_lantern'
          ? [{ fx: 0.5, fy: 0.62, r: 0.62, color: 0x9dff7a, alpha: 0.16 }]
          : [];
    for (const g of spots) {
      const glow = this.add.ellipse(img.x + img.displayWidth * g.fx, img.y + img.displayHeight * g.fy, img.displayWidth * g.r * 2, img.displayWidth * g.r * 2, g.color, g.alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(251);
      this.decorGlows.push(glow);
    }
  }

  /** Open the Shop over the game. The game scene is paused until it closes. */
  openShop(): void {
    this.openPanel('Shop');
  }

  /** Open the Recipe Book over the game (read-only). */
  openRecipeBook(): void {
    this.openPanel('RecipeBook');
  }

  /** Open the restaurant list. Picking another open restaurant restarts this scene in it. */
  openRestaurants(): void {
    this.openPanel('RestaurantSelect');
  }

  private openPanel(key: 'Shop' | 'RecipeBook' | 'RestaurantSelect'): void {
    if (this.paused || this.state.closed || this.overlay.visible || this.storyCard.isShowing || this.levelUpCard.isShowing) return;
    this.setSelectedSlot(null);
    this.chef.hide();
    this.hand.hide();
    audio.setSizzle(0);
    if (key === 'RecipeBook') {
      LocalAnalytics.track('recipe_book_opened', this.restaurant.id);
      SaveSystem.data.recipeBookSeenLevel = this.state.level;
      this.menuButtons.setNewBadge(false);
    }
    this.saveNow();
    const data: RestaurantSelectData = {
      state: this.state,
      current: this.restaurant.id,
      onClose: () => {
        this.syncDecor();
        this.updateShopBadge();
        this.scene.resume();
      },
      onPick: (id: string) => startRestaurant(this, id),
    };
    this.scene.launch(key, data);
    this.scene.pause();
  }

  /** Highlight the Shop button whenever an upgrade can be bought or an unlocked Chef's Choice perk has no pick yet. */
  private updateShopBadge(): void {
    const s = this.state;
    const save = SaveSystem.data;
    const canUpgrade = s.cfg.upgrades.upgrades.some((u) => canBuy(s.cfg.upgrades.upgrades, save.owned, u.id, s.level, s.coins).ok);
    const freePerk = slotsFor('diner').some((slot) => slotUnlocked(slot, s.level) && !pickedOption('diner', slot, save.choices, s.level));
    this.menuButtons.setShopBadge(canUpgrade || freePerk);
  }

  private sayChef(line: { text: string; hold: number } | null): void {
    if (!line || this.paused || this.state.closed || this.storyCard.isShowing) return;
    this.chef.show(line.text, line.hold);
    this.chefLastAt = this.state.clock;
  }

  private addCustomer(id: number): void {
    const c = this.state.customers.find((x) => x.id === id);
    if (!c) return;
    const view = new CustomerView(this, this.layout, c, this.fx);
    view.body.on('pointerdown', () => this.onCustomerTap(id));
    this.custViews.set(id, view);
  }

  private removeItem(slot: number, poof: boolean): void {
    const v = this.items.get(slot);
    if (!v) return;
    this.items.delete(slot);
    if (this.selectedSlot === slot) this.selectedSlot = null;
    v.leaving = true;
    if (poof && !SaveSystem.reduceMotion()) {
      this.fx.burst(v.x, v.y, 0x9a9a9a, 6, 30, 350);
      this.tweens.add({ targets: v, scale: 0, alpha: 0, duration: 200, onComplete: () => v.destroy() });
    } else v.destroy();
  }

  // ---------------------------------------------------------------- daily login bonus

  /**
   * First thing after the scene opens (from the title screen or straight in): on a new day, a friendly popup pays the day's coins.
   * Never for a brand-new player (that visit is only recorded), never during the guided first levels (the bonus simply waits, nothing is recorded),
   * and never under ?debug, so scripted test runs start clean.
   */
  private applyLoginBonus(): void {
    if (pageQuery().has('debug')) return;
    const save = SaveSystem.data;
    const hasProgress = hasSavedProgress(save);
    const r = checkLogin({ lastLoginDay: save.lastLoginDay, loginStreak: save.loginStreak }, this.dayKey, hasProgress);
    if (r.reward > 0 && this.state.level < LOGIN_FROM_LEVEL) return;
    if (r.next.lastLoginDay === save.lastLoginDay && r.next.loginStreak === save.loginStreak) return;
    save.lastLoginDay = r.next.lastLoginDay;
    save.loginStreak = r.next.loginStreak;
    if (r.reward > 0) {
      this.state.awardBonus(r.reward);
      this.storyCard.show({ id: 'login_bonus', title: 'Welcome back!', text: `Day ${r.day} bonus: +${r.reward} coins` });
    }
    this.saveNow();
  }

  /** One line for the Closed screen once today's bonus is collected: what coming back tomorrow pays. */
  private comeBackLine(): string {
    const save = SaveSystem.data;
    if (this.state.level < LOGIN_FROM_LEVEL || save.lastLoginDay !== this.dayKey) return '';
    return `\nCome back tomorrow: +${tomorrowReward({ lastLoginDay: save.lastLoginDay, loginStreak: save.loginStreak })} coins`;
  }

  // ---------------------------------------------------------------- mini-goals

  private goalEnv(): GoalEnv {
    const cfg = this.state.cfg;
    return { level: this.state.level, items: levelDef(cfg, this.state.level).items, itemName: (k) => cfg.recipes.items[k].name, maxCombo: cfg.combo.maxCombo, wanted: this.state.customers.filter((c) => c.mood === 'waiting').flatMap((c) => c.items.filter((_, i) => !c.delivered[i])) };
  }

  /** Goals need a calm screen: not while the pointing hand is teaching (Lv 1, Lv 2 before the first burger), and not under a card, overlay, pause or Closed screen. */
  private goalsAllowed(): boolean {
    return goalsUnlocked(this.state.level, tutorialActive(this.state)) && !this.paused && !this.state.closed && !this.overlay.visible && !this.storyCard.isShowing && !this.levelUpCard.isShowing;
  }

  /** Every kitchen event also goes to the goal tracker; a finished goal pays out and shows "Goal complete". */
  private countGoal(e: GameEvent): void {
    if (!goalsUnlocked(this.state.level, tutorialActive(this.state)) || !this.goals.current) return;
    const ge = toGoalEvent(e, (customer, i) => this.state.customers.find((c) => c.id === customer)?.items[i]);
    if (!ge) return;
    const done = this.goals.onEvent(ge, this.goalEnv());
    if (!done) return;
    this.state.awardGoal(done.coins, done.xp);
    this.goalToasts.push(`Goal complete! +${done.coins} coins  +${done.xp} XP`);
  }

  private updateGoals(dt: number): void {
    const ok = this.goalsAllowed();
    if (ok) {
      const env = this.goalEnv();
      this.goals.ensure(env);
      this.goals.tick(dt, env);
    }
    // Goals keep tracking in the model while the banner is hidden; the pure timer decides when the banner shows (6 s for a new goal, 3 s on progress/completion).
    const unlocked = goalsUnlocked(this.state.level, tutorialActive(this.state));
    this.goalBanner.update(unlocked ? this.goals.current : null, { dtMs: dt * 1000, completed: this.goals.completed, blocked: !ok || this.hand.visible || this.chestCard.isShowing });
    this.dailyPlate.update(unlocked ? DailyGoalSystem.progress() : NO_PROGRESS, { dtMs: dt * 1000, claimed: DailyGoalSystem.claimed, blocked: !ok || this.hand.visible || this.chestCard.isShowing });
    const msg = ok && !this.toast.visible ? this.goalToasts.splice(0, 1)[0] : undefined;
    if (msg) this.toast.show(msg);
  }

  /** Short-lived text that rises and fades (Rush, Combo, tip). */
  private floatText(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: '24px', color, stroke: '#2B1B17', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(960);
    if (SaveSystem.reduceMotion()) {
      this.time.delayedCall(900, () => t.destroy());
      return;
    }
    t.setScale(0.6);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.Out' });
    this.tweens.add({ targets: t, y: y - 34, alpha: 0, duration: 900, delay: 250, onComplete: () => t.destroy() });
  }

  private flyCoins(from: { x: number; y: number }, count: number): void {
    flyCoins(this, this.hud.coinIcon, from, count);
  }

  // ---------------------------------------------------------------- loop

  /** Feed one event to the badge counters and award any badge that just reached its target (a small toast, no coins). */
  private badgeEvent(e: BadgeEvent): void {
    SaveSystem.data.stats = track(SaveSystem.data.stats, e);
    const won = newlyEarned(defaultBadges, SaveSystem.data.stats, SaveSystem.data.badges);
    if (won.length === 0) return;
    SaveSystem.data.badges = [...SaveSystem.data.badges, ...won.map((b) => b.id)];
    this.saveNow();
    for (const b of won) this.badgeQueue.push(b.name);
    this.nextBadgeToast();
  }

  private badgeToastBusy = false;
  private nextBadgeToast(): void {
    if (this.badgeToastBusy) return;
    const [name] = this.badgeQueue.splice(0, 1);
    if (!name) return;
    this.badgeToastBusy = true;
    this.sayChef(this.chefTalk.say('badge', this.state.clock));
    this.toast.show(`Badge earned: ${name}!`);
    audio.play('badge');
    this.time.delayedCall(2200, () => {
      this.badgeToastBusy = false;
      this.nextBadgeToast();
    });
  }

  override update(time: number, delta: number): void {
    LocalAnalytics.tick(delta);
    if (this.state.coinsEarned !== this.earnedSeen) {
      const gained = this.state.coinsEarned - this.earnedSeen;
      this.earnedSeen = this.state.coinsEarned;
      this.badgeEvent({ type: 'coins', amount: gained });
    }
    const dtReal = Math.min(delta / 1000, 0.1);
    const portrait = isPortraitBlocked(window.innerWidth, window.innerHeight);
    if (shouldTickSimulation({ paused: this.paused, portrait, storyShowing: this.storyCard.isShowing, adActive: this.ads.active })) {
      const dt = dtReal * this.speed;
      // run the model in small steps so a speed-up never skips a phase
      const steps = Math.max(1, Math.ceil(dt / 0.05));
      for (let i = 0; i < steps; i++) this.state.update(dt / steps);
    }
    for (const e of this.state.drainEvents()) this.handle(e);

    // keep views in step with the model
    for (const c of this.state.customers) {
      if (!this.custViews.has(c.id) && c.mood !== 'angry' && c.mood !== 'happy') this.addCustomer(c.id);
      this.custViews.get(c.id)?.update(c, time, this.state.isRush(c));
    }
    for (const slot of this.state.slots) {
      const v = this.items.get(slot.index);
      if (slot.item && !v) {
        const nv = this.makeItem(slot.index);
        if (nv) !isBurgerKind(slot.item.kind) ? nv.showFries() : nv.syncLayers(slot.item.placed, slot.item.building, false);
      } else if (!slot.item && v && !v.leaving) this.removeItem(slot.index, false);
    }
    this.atmosphere?.update(delta);
    this.stock.update(this.state.level);
    this.stock.updateDough(this.state);
    this.stations.update(this.state, time);
    this.pours.update(this.state, time);
    this.syncPourItems();
    this.hud.update(this.state, dtReal);
    this.orderNote.update();
    this.introGlow.update(time);
    if (this.state.event?.def.bat) this.bats.update(this.state.event.def.duration - this.state.event.remaining);
    this.updateGoals(dtReal);
    if (this.state.event) this.banner.update(this.state.event.remaining);
    this.updateHint();
    this.maybeShowStory();
    this.runDueAd();
    if (!this.paused && !this.state.closed && this.state.clock - this.chefLastAt > CHEF_IDLE_AFTER) {
      this.chefLastAt = this.state.clock;
      this.sayChef(this.chefTalk.say('idle', this.state.clock));
    }

    const cooking = this.state.vats.filter((v) => v && v.phase !== 'burnt').length + this.state.burners.filter((b) => b && b.phase !== 'burnt').length + this.state.ovens.filter((o) => o && o.phase !== 'burnt').length;
    audio.setSizzle(this.paused || portrait || this.state.closed ? 0 : Math.min(1, cooking / 2));

    if (time - this.lastSave > SAVE_EVERY_MS) this.saveNow();
  }

  private zoneCenter(station: string): { x: number; y: number } | null {
    const z = this.views.find((v) => v.zone.station === station);
    return z ? { x: z.rect.x + z.rect.width / 2, y: z.rect.y + z.rect.height / 2 } : null;
  }

  private updateHint(): void {
    const hint = this.paused || this.overlay.visible || this.storyCard.isShowing ? null : nextHint(this.state);
    if (!hint) return this.hand.hide();
    const off = { x: 6, y: 8 };
    const tap = (key: string, p: { x: number; y: number } | null) => (p ? this.hand.point(key, { x: p.x + off.x, y: p.y + off.y }) : this.hand.hide());
    switch (hint.kind) {
      case 'fries_bin':
        return tap('fries_bin', this.zoneCenter('fries_bin'));
      case 'vat':
        return tap(`vat${hint.vat}:${this.state.vats[hint.vat]?.phase ?? 'empty'}`, this.stations.vatPos(hint.vat));
      case 'grill':
        return tap(`grill${hint.burner}:${this.state.burners[hint.burner]?.phase ?? 'empty'}:${this.state.burners[hint.burner]?.side ?? 0}`, this.stations.burnerPos(hint.burner));
      case 'patty_tray':
        return tap('patty_tray', this.zoneCenter('patty_tray'));
      case 'buns':
        return tap('buns', this.zoneCenter('buns'));
      case 'topping':
        return tap(`topping:${hint.layer}`, this.zoneCenter(hint.layer));
      case 'drag': {
        const from = this.slotPos(hint.slot);
        const cv = this.custViews.get(hint.customer);
        if (cv) this.hand.point(`drag${hint.slot}-${hint.customer}`, { x: from.x, y: from.y }, cv.center);
        else this.hand.hide();
      }
    }
  }

  /** The player's calendar day when this visit started (for the Daily Special). */
  private dayKey = '';

  private saveNow(): void {
    if (!this.debugSave.canSave()) return;
    SaveSystem.data.level = this.state.level;
    SaveSystem.data.xp = this.state.xp;
    SaveSystem.data.coins = this.state.coins;
    SaveSystem.data.mastery = Object.fromEntries(Object.entries(this.state.mastery).filter(([, n]) => (n ?? 0) > 0)) as Record<string, number>;
    if (this.state.special?.done) SaveSystem.data.specialDay = this.dayKey;
    SaveSystem.save();
    this.lastSave = performance.now();
  }

  // ---------------------------------------------------------------- pause

  private adDue = false;

  private isModalOpen(): boolean {
    return this.storyCard.isShowing || this.levelUpCard.isShowing || this.chestCard.isShowing;
  }

  private adHost(): AdHost {
    return {
      sdk: adSdk,
      pauseAudio: () => {
        audio.setSizzle(0);
        audio.pauseAll();
      },
      resumeAudio: () => audio.resumeAll(),
      setPaused: (p) => {
        this.paused = p;
      },
      isClosed: () => this.state.closed,
      canResumeGameplay: () => !this.overlay.visible && !this.isModalOpen(),
      reopenFull: () => this.state.reopen(true),
      setNoAdMessage: () => this.overlay.setSub('No ad available right now.\nYou can still reopen.'),
      isAlive: () => this.sceneAlive,
    };
  }

  /**
   * A mid-game ad at a natural break. The game and sound stay frozen while it plays; `then` always runs afterwards,
   * also when no ad was shown (no SDK, cooldown, error, rejection), so it can never block the player.
   */
  private breakAd(then?: () => void): void {
    void this.ads.breakAd(this.adHost(), then);
  }

  /** Rewarded ad on the Closed screen: reopen at full reputation, but only if the ad is watched to the end. */
  private reviveWithAd(): void {
    void this.ads.reviveWithAd(this.adHost());
  }

  /** Load the diner extras art a feature will need soon (background load; views skip their art until it arrives). */
  private prepareDinerArt(): void {
    if (this.state.level >= 4) loadDinerArt(this, 'chest'); // the Lv 5 chest, and the coin bag the bat drops
    if (this.state.level >= 3) loadDinerArt(this, 'bat');
    if (this.state.level >= 4) loadDinerArt(this, 'decor', () => this.syncDecor()); // the decor art (shop pieces from Lv 5 and the chest prizes)
    if (this.state.level >= 7) loadDinerArt(this, 'badges'); // the regulars' heart and the badge icons
    const burgerVariantUnlock = this.state.cfg.recipes.items.cheeseburger.unlockLevel;
    if (this.state.level >= burgerVariantUnlock - 1) {
      // Fetch the 215 KiB burger-variant art one Lv before it is needed, not during the initial game load.
      loadLazyImages(this, ['cheese', 'onion', 'pickle', 'cheeseburger_cooked', 'garden_burger_cooked', 'deluxe_burger_cooked']);
    }
    loadGhostLooks(this, this.state.level); // the lilac ghost (Lv 3), fetched one Lv early
  }

  /** A spooky event began: change the room's look, or send the bat on its flights. */
  private startEventFx(def: EventDef): void {
    this.atmosphere?.setEventLook(def.look ?? 'none');
    if (def.look === 'moon') audio.play('moon');
    if (def.bat) this.bats.start(batSchedule(def.bat.flights, def.duration, makeRng(Date.now() & 0xffff)));
  }

  private endEventFx(): void {
    // A spooky event ending must not switch off the lights of a Haunted Fever that is still running.
    this.atmosphere?.setEventLook(this.state.isFever ? 'lights' : 'none');
    this.bats.clear();
  }

  /** The player tapped a bat: the model pays the bag; show the bag falling and the coins flying in. */
  private tapBat(x: number, y: number): void {
    if (this.paused) return; // a menu or card is open over the kitchen
    audio.unlock();
    if (this.state.catchBat() > 0) this.bats.caught(x, y);
  }

  private onBatCaught(coins: number): void {
    const at = this.bats.positions()[0] ?? { x: LOGICAL_WIDTH / 2, y: 140 };
    this.fx.burst(at.x, at.y, 0xf6c445, 10, 46, 500);
    this.floatText(at.x, at.y - 10, `+${coins}`, '#F6C445');
    if (hasDinerArt(this, 'coin_bag')) {
      const bag = this.add.image(at.x, at.y, dxKey('coin_bag')).setOrigin(0.5, 1).setScale(0.22).setDepth(700);
      if (SaveSystem.reduceMotion()) this.time.delayedCall(700, () => bag.destroy());
      else this.tweens.add({ targets: bag, y: at.y + 90, duration: 520, ease: 'Bounce.Out', onComplete: () => this.tweens.add({ targets: bag, alpha: 0, duration: 260, delay: 220, onComplete: () => bag.destroy() }) });
    }
    this.flyCoins({ x: at.x, y: at.y + 60 }, Math.min(6, 2 + Math.floor(coins / 10)));
    audio.play('coin');
    this.saveNow();
  }

  /** The last level-up card is gone: the calm-moment ad is queued, then any station intro card that is due shows (non-blocking). */
  private afterLevelUpCards(): void {
    this.levelBreakAd();
    this.showChests();
  }

  /** A player who is already past a milestone (an older save) gets the chest claim cards a moment after the game starts, one per missed chest. */
  private claimMissedChests(): void {
    if (dueChests(defaultChests, this.state.level, SaveSystem.data.chestsOpened).length === 0) return;
    const tryShow = (): void => {
      if (this.storyCard.isShowing || this.levelUpCard.isShowing || this.paused) this.time.delayedCall(2000, tryShow);
      else this.showChests();
    };
    this.time.delayedCall(2500, tryShow);
  }

  /** Milestone chest cards (Lv 5, 10, 14), one after the other, then any station intro. A chest pays once: the Lv goes into `chestsOpened` when it is opened. */
  private showChests(): void {
    const due = dueChests(defaultChests, this.state.level, SaveSystem.data.chestsOpened);
    if (due.length === 0 || this.chestCard.isShowing) {
      if (!this.chestCard.isShowing) this.showIntros();
      return;
    }
    this.chestCard.show(
      due[0],
      (c) => {
        SaveSystem.data.chestsOpened = openedAfter(SaveSystem.data.chestsOpened, c);
        this.badgeEvent({ type: 'chest' });
        this.sayChef(this.chefTalk.say('chest', this.state.clock));
        this.state.awardChest(c.coins);
        const prize = c.decorId ? this.state.cfg.decor.items.find((d) => d.id === c.decorId) : undefined;
        const lines = [`+${c.coins} coins`];
        if (prize && !SaveSystem.data.decor.includes(prize.id)) {
          SaveSystem.data.decor = [...SaveSystem.data.decor, prize.id];
          this.state.mods = withChoices(withDecorPerks(modsFor(this.state.cfg.upgrades.upgrades, SaveSystem.data.owned), this.state.cfg.decor.items, SaveSystem.data.decor), 'diner', SaveSystem.data.choices, this.state.level);
          this.syncDecor();
          lines.push(`${prize.name} for the wall!`);
        }
        this.flyCoins({ x: LOGICAL_WIDTH / 2, y: 330 }, Math.min(8, 3 + Math.floor(c.coins / 60)));
        this.saveNow();
        return lines;
      },
      () => this.showChests(),
    );
  }

  /** "New: <station>!" plus a glow on the new station, once per player. Several due at once (a jump of levels) show one after the other. */
  private showIntros(): void {
    const due = dueIntros(defaultIntros, this.state.level, SaveSystem.data.seenIntros);
    if (due.length === 0) return;
    const card = due[0];
    SaveSystem.data.seenIntros = seenAfterIntro(SaveSystem.data.seenIntros, card.id);
    this.saveNow();
    this.introCard.show(introText(card));
    this.introGlow.show(card.zones.flatMap((id) => this.views.filter((v) => v.zone.id === id).map((v) => ({ id, rect: v.rect }))));
    if (due.length > 1) this.time.delayedCall(4300, () => this.showIntros());
  }

  /** After the last level-up card: an ad is due from Lv 3 on; it runs at the next calm moment (see `runDueAd`). */
  private levelBreakAd(): void {
    if (this.state.level >= 3) this.adDue = true;
  }

  /** Runs a due ad only when nothing else is open: no pause, closed overlay, story card or level-up card. */
  private runDueAd(): void {
    if (!this.adDue || this.ads.busy) return;
    if (this.paused || this.state.closed || this.overlay.visible || this.isModalOpen()) return;
    this.adDue = false;
    this.breakAd();
  }

  /** Android app: it went to the background or Back was pressed. Pauses like losing window focus; does nothing while a panel already holds the game. */
  pauseFromSystem(): void {
    if (this.scene.isActive()) this.onBlur();
  }

  /** What the Android Back button needs to know. */
  get backState(): { paused: boolean; closed: boolean; adActive: boolean } {
    return { paused: this.paused, closed: this.state.closed, adActive: this.ads.active };
  }

  private onBlur(): void {
    handleSceneBlur({
      adActive: this.ads.active,
      adPending: this.ads.pending,
      paused: this.paused,
      closed: this.state.closed,
      overlayVisible: this.overlay.visible,
      modalOpen: this.isModalOpen(),
      isClosed: () => this.state.closed,
      isModalOpen: () => this.isModalOpen(),
      setPaused: (p) => {
        this.paused = p;
      },
      pauseAudio: () => {
        audio.setSizzle(0);
        audio.pauseAll();
      },
      resumeAudio: () => audio.resumeAll(),
      gameplayStop: () => CrazyGames.gameplayStop(),
      gameplayStart: () => CrazyGames.gameplayStart(),
      showPausedOverlay: (onResume) => this.overlay.show('Paused', '', 'Resume', onResume),
      hideOverlay: () => this.overlay.hide(),
    });
  }

  private cleanup(): void {
    this.sceneAlive = false;
    this.ads.reset();
    if (!this.debugSave.restore(SaveSystem.data) && this.state) this.saveNow();
    this.prepTray = null;
    this.drinkBadge?.destroy();
    this.drinkBadge = undefined;
    this.decorViews.clear();
    this.introCard.destroy();
    this.chestCard.destroy();
    this.decorGlows.forEach((g) => g.destroy());
    this.decorGlows = [];
    this.introGlow.destroy();
    this.bats.destroy();
    this.input.keyboard?.off('keydown-Z', this.toggleZones, this);
    this.input.keyboard?.off('keydown-B', this.openShop, this);
    this.input.keyboard?.off('keydown-R', this.openRecipeBook, this);
    this.input.keyboard?.off('keydown-T', this.openRestaurants, this);
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('dragstart', this.onDragStart, this);
    this.input.off('drag', this.onDrag, this);
    this.input.off('dragend', this.onDragEnd, this);
    this.game.events.off(Phaser.Core.Events.BLUR, this.onBlur, this);
    animGuard.cancelAll();
    this.stations.destroy();
    this.stock.destroy();
    this.pours.destroy();
    this.hand.destroy();
    this.storyCard.destroy();
    this.goalBanner.destroy();
    this.dailyPlate?.destroy();
    this.fx.destroy();
    this.atmosphere?.destroy();
    this.atmosphere = undefined;
    this.items.clear();
    this.pourItems.clear();
    this.custViews.clear();
    this.views = [];
    audio.setSizzle(0);
    audio.stopMusic();
    audio.stopAmbience();
    this.roomFx?.destroy();
    this.roomFx = undefined;
    CrazyGames.gameplayStop();
  }
}
