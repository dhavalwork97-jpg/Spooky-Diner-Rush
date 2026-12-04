import { isCustomId } from '../game/pizza/pizzaCustom';
import Phaser from 'phaser';
import type { BackgroundPlacement } from '../kitchen/zones';
import type { CookPhase } from '../game/cook';
import { makeRng } from '../game/rng';
import { OvenDoorMachine, ovenDoorTarget, type DoorState } from '../game/pizza/pizzaOvenDoor';
import { defaultPizzaConfig, type DishDef, type PizzaConfig, type PizzaZone } from '../game/pizza/pizzaConfig';
import type { PizzaItem, PizzaKitchenState } from '../game/pizza/PizzaKitchenState';
import sheetMeta from '../../data/pizza_sheets.json';
import { SaveSystem } from '../systems/SaveSystem';
import { pop, shake } from '../anim/helpers';
import type { ParticlePool } from '../anim/ParticlePool';
import type { Ring } from './Ring';

// Pizza Place visual layer: preserve the kitchen background and draw prepared pizzas, the active oven pizza and four plate pizzas over it.
// Views only READ the kitchen model (PizzaKitchenState). They never decide when anything is done.

interface SheetMeta {
  key: string;
  image: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  frameCount: number;
  clips: Record<string, { from: number; to: number; fps: number; loop: boolean }>;
  closedFrame?: number;
  openHoldFrame?: number;
  slots?: number[][];
  slotEllipse?: number[];
}
const SHEETS = sheetMeta as unknown as Record<string, SheetMeta>;

const ATLASES = ['raw_layers', 'baked_layers', 'toppings_a', 'toppings_b', 'ingredient_icons', 'pizza_icons', 'pizza_plated', 'pizza_prep', 'sides_items', 'fried_items', 'effects', 'cups_icons'] as const;
/** pizza_plated frames: a 3/4-view pizza (body ellipse 618 x 420 in a 718 x 520 frame that also holds its soft shadow). */
const PLATED_PAD = 718 / 618;
const PLATED_BODY_RATIO = 420 / 618;
export const atlasKey = (name: string): string => `pz_${name}`;
export const doorKey = (sheet: string): string => `pz_door_${sheet}`;
export const sheetKey = (name: string): string => `pz_sheet_${name}`;

/** Queue the Pizza Place art (backgrounds are loaded by the scene). Missing files are reported by the scene's loaderror handler. */
export function loadPizzaArt(scene: Phaser.Scene): void {
  for (const a of ATLASES) scene.load.atlas(atlasKey(a), `assets/pizza/atlases/${a}.webp`, `assets/pizza/atlases/${a}.atlas.json`);
  for (const m of Object.values(SHEETS)) scene.load.spritesheet(sheetKey(m.key), `assets/pizza/sheets/${m.image}`, { frameWidth: m.frameWidth, frameHeight: m.frameHeight });
  // Door-only copies of the two oven sheets (the door area of every frame), laid over the painted ovens.
  for (const d of Object.values(OVEN_DOORS)) scene.load.spritesheet(doorKey(d.sheet), `assets/pizza/sheets/${d.sheet}_door.webp`, { frameWidth: d.crop.w, frameHeight: d.crop.h });
}

/** Which atlas holds a frame (frame names repeat between atlases, so the lookup is explicit). */
export function iconFrame(dish: DishDef): { atlas: string; frame: string } {
  switch (dish.kind) {
    case 'pizza':
      // A custom (build-your-own) pizza has no picture of its own: it shows as a plain pizza when carried; its bubble lists the ingredients.
      return { atlas: atlasKey('pizza_icons'), frame: isCustomId(dish.id) ? 'cheese' : dish.id.replace(/_pizza$/, '') };
    case 'side':
      return { atlas: atlasKey('sides_items'), frame: `${dish.id}_ready` };
    case 'fried':
      return { atlas: atlasKey('fried_items'), frame: `${dish.basket === 1 ? 'wings' : 'fries'}_ready` };
    default:
      return { atlas: atlasKey('cups_icons'), frame: 'icecream_full_icon_128' };
  }
}
export function ingredientFrame(step: string): { atlas: string; frame: string } {
  const [kind, id] = step.split(':');
  return { atlas: atlasKey('ingredient_icons'), frame: kind === 'topping' ? id : `${kind}_${id}` };
}

const hasFrame = (scene: Phaser.Scene, atlas: string, frame: string): boolean => scene.textures.exists(atlas) && scene.textures.get(atlas).has(frame);

/** Frame of a sheet clip `t` seconds after it started. */
export function clipFrame(meta: SheetMeta, clip: string, t: number): number {
  const c = meta.clips[clip];
  if (!c) return 0;
  const n = c.to - c.from + 1;
  const i = Math.floor(Math.max(0, t) * c.fps);
  return c.from + (c.loop ? i % n : Math.min(n - 1, i));
}

const TINT: Record<string, number> = { cooking: 0xe9e1d2, ready: 0xffffff, warning: 0xe2ae6a, danger: 0xc98a4a, burnt: 0x3a2f28 };
const TOP_FRAMES_A = new Set(['pepperoni', 'mushroom', 'olive', 'bell_pepper', 'red_onion', 'jalapeno']);
const DEPTH_OVEN = 22;
type DoorBox = { sheet: string; x: number; y: number; w: number; crop: { x: number; y: number; w: number; h: number } };
/** Where each oven door sits over the painted oven mouth (2752x1536 background px) and which part of its sheet frame is the door. */
const DOOR_ART_W = 2752; // the door boxes below were measured on the 2752-px-wide background image
const OVEN_DOORS: { big: DoorBox; small: DoorBox } = {
  big: { sheet: 'oven_big', x: 1995, y: 563, w: 407, crop: { x: 54, y: 66, w: 182, h: 114 } },
  small: { sheet: 'oven_small', x: 2494, y: 675, w: 205, crop: { x: 36, y: 45, w: 147, h: 105 } },
};
const DEPTH_ITEMS = 26;
/** Length of the dough-rolling crossfade. */
const ROLL_MS = 260;

/** A pizza picture built from the layer atlases. `top` is the flat view on a board; `oven` squashes it for the brick oven. Rebuilt when its signature changes. */
class PizzaPicture {
  readonly box: Phaser.GameObjects.Container;
  private sig = '';
  /** `squash` flattens the picture vertically so a round pizza lies on a plate or board seen at an angle (1 = seen from straight above). */
  constructor(private scene: Phaser.Scene, private diameter: number, depth: number, private squash = 1) {
    this.box = scene.add.container(0, 0).setDepth(depth).setVisible(false);
  }
  setPos(x: number, y: number): void {
    this.box.setPosition(x, y);
  }
  /** A quick squash-and-stretch on top of the picture's own flattening (1, 1 = none), like the diner's food squishing when it lands. */
  setSquish(sx: number, sy: number): void {
    this.box.setScale(sx, this.squash * sy);
  }
  hide(): void {
    this.box.setVisible(false);
    this.sig = '';
  }
  show(item: PizzaItem, mode: 'top' | 'oven', phase: CookPhase | null): void {
    const sig = `${item.id}|${item.dish ?? ""}|${item.placed.join(',')}|${mode}|${phase}`;
    this.box.setVisible(true);
    if (sig === this.sig) return;
    this.sig = sig;
    this.box.removeAll(true);
    const s = this.scene;
    const D = this.diameter;
    const tint = phase ? (TINT[phase] ?? 0xffffff) : 0xffffff;
    const raw = atlasKey('raw_layers');
    const add = (atlas: string, frame: string, w: number, tinted: boolean): Phaser.GameObjects.Image | null => {
      if (!hasFrame(s, atlas, frame)) return null;
      const img = s.add.image(0, 0, atlas, frame);
      img.setScale(w / img.width);
      if (tinted) img.setTint(tint);
      this.box.add(img);
      return img;
    };
    const sauce = item.placed.find((p) => p.startsWith('sauce:'))?.slice(6);
    const cheese = item.placed.find((p) => p.startsWith('cheese:'))?.slice(7);
    const phaseName = phase === 'warning' || phase === 'danger' ? 'overcooking' : phase === 'burnt' ? 'burnt' : 'ready';
    // A baked pizza lying on a board or plate: the finished dish picture (the same art as the order bubbles), not tinted raw layers.
    const baked = mode === 'top' && phase !== null;
    const dishId = item.dish && !isCustomId(item.dish) ? item.dish : null;
    const dishFrame = dishId ? dishId.replace(/_pizza$/, '') : cheese === 'white' ? 'white' : 'cheese';
    let bakedIcon: Phaser.GameObjects.Image | null = null;
    if (baked) {
      // The painted 3/4-view pizza; the container's squash is relative to a round pizza, so stretch the picture back up by its own body ratio.
      const plated = add(atlasKey('pizza_plated'), dishFrame, D * PLATED_PAD, true);
      if (plated) {
        plated.setScale(plated.scaleX, plated.scaleX / PLATED_BODY_RATIO);
        bakedIcon = plated;
      } else bakedIcon = add(atlasKey('pizza_icons'), dishFrame, D, true);
    }
    if (bakedIcon) {
      // The picture already shows the dish's toppings; a build-your-own pizza gets its chosen toppings scattered over a plain base below.
    } else if (mode === 'oven') {
      // Baked layers are drawn in the oven's slanted view already.
      add(atlasKey('baked_layers'), `dough_${phaseName}`, D, phase === 'cooking');
      if (cheese) add(atlasKey('baked_layers'), `${cheese === 'white' ? 'white_cheese' : 'cheese'}_${phaseName}`, D * 0.92, phase === 'cooking');
    } else {
      // Raw preparation step: one painted 3/4-view picture per step (dough, then sauce, then cheese over that sauce); the old flat layers stay as a fallback.
      const prepFrame = sauce && cheese ? `cheese_${cheese}_${sauce}` : sauce ? `sauce_${sauce}` : 'dough';
      const prepPic = add(atlasKey('pizza_prep'), prepFrame, D * PLATED_PAD, true);
      if (prepPic) prepPic.setScale(prepPic.scaleX, prepPic.scaleX / PLATED_BODY_RATIO);
      else {
        add(raw, 'dough_disc', D, true);
        if (sauce) add(raw, `sauce_${sauce}`, D * 0.9, true);
        if (cheese) add(raw, `cheese_${cheese}`, D * 0.9, true);
      }
    }
    const tops = bakedIcon && dishId ? [] : item.placed.filter((p) => p.startsWith('topping:')).map((p) => p.slice(8));
    const flat = mode === 'oven' ? 1 : this.squash;
    const pieces: { img: Phaser.GameObjects.Image; y: number }[] = [];
    tops.forEach((t, ti) => {
      const atlas = atlasKey(TOP_FRAMES_A.has(t) ? 'toppings_a' : 'toppings_b');
      const rng = makeRng(item.id * 7919 + ti * 131 + 5);
      const count = 7;
      for (let i = 0; i < count; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = Math.sqrt(rng()) * D * (mode === 'oven' ? 0.3 : 0.32);
        const img = add(atlas, `${t}_${1 + Math.floor(rng() * 3)}`, D * 0.22, true);
        if (!img) continue;
        // The pieces are painted in the same 3/4 view as the pizza, so they are neither rotated nor flattened again: undo the container's squash and only mirror some of them.
        img.setScale(img.scaleX, img.scaleX / flat);
        if (rng() < 0.5) img.setFlipX(true);
        const y = Math.sin(ang) * rad * (mode === 'oven' ? 0.55 : 1);
        img.setPosition(Math.cos(ang) * rad, y);
        pieces.push({ img, y });
      }
    });
    // Pieces nearer the front overlap the ones behind them.
    pieces.sort((a, b) => a.y - b.y).forEach((q) => this.box.bringToTop(q.img));
    this.box.setScale(1, mode === 'oven' ? 1 : this.squash);
  }
}

type Spot = { x: number; y: number };
interface TrayPic {
  img: Phaser.GameObjects.Image;
  key: string;
}

export type RingFactory = (x: number, y: number, radius: number) => Ring;

export class PizzaViews {
  private px: number; // logical px per background px
  private ovenBig?: Phaser.GameObjects.Sprite;
  private ovenSmall?: Phaser.GameObjects.Sprite;
  private fryer: (Phaser.GameObjects.Sprite | undefined)[] = [];
  private fryerSince: { phase: CookPhase | null; at: number }[] = [];
  private ice?: Phaser.GameObjects.Sprite;
  private iceCups: Phaser.GameObjects.Image[] = [];
  private bigDoor: OvenDoorMachine;
  private smallDoor: OvenDoorMachine;
  private boards: PizzaPicture[] = [];
  private boardDiameter = 0;
  private platePics: PizzaPicture[] = [];
  // A cooked pizza hovers over its plate like the diner's served food: it bobs gently, a soft shadow stays on the plate and a glow pulses while it waits to be served.
  private plateShadow: Phaser.GameObjects.Ellipse[] = [];
  private plateItem: number[] = [];
  private plateSince: number[] = [];
  private plateSize = 90;
  private ovenPics: PizzaPicture[] = [];
  private smallPizzaPic?: PizzaPicture;
  private rings = new Map<string, Ring>();
  private smallPics: (TrayPic | null)[] = [];
  private lastClock = 0;
  private ovenFullShakeKey = 'pz_oven_shake';
  private lastPhase = { ovens: [] as (CookPhase | null)[] };

  constructor(private scene: Phaser.Scene, private bg: BackgroundPlacement, private s: PizzaKitchenState, private fx: ParticlePool, private ringFor: RingFactory, private cfg: PizzaConfig = defaultPizzaConfig) {
    this.px = bg.width / cfg.art.width;
    const o = cfg.oven;
    this.bigDoor = new OvenDoorMachine(o.doorMinGap, o.openSeconds, o.closeSeconds);
    this.smallDoor = new OvenDoorMachine(o.doorMinGap, o.openSeconds, o.closeSeconds);
    this.buildStations();
    // Boards and plates are seen at an angle (ellipses), so their pizzas are sized by zone width and flattened a little.
    const boardD = Math.min(...cfg.zones.filter((z) => z.action === 'board').map((z) => z.width * bg.width)) * 0.77;
    for (let i = 0; i < s.boards.length; i++) {
      this.boards.push(new PizzaPicture(scene, boardD, DEPTH_ITEMS, 0.68));
      this.boardDiameter = boardD;
    }
    const ovenZones = cfg.zones.filter((z) => z.action === 'oven');
    const ovenD = ovenZones.length ? Math.min(...ovenZones.map((z) => Math.min(z.width * bg.width, z.height * bg.height))) * 0.72 : 100;
    for (let i = 0; i < s.ovens.length; i++) this.ovenPics.push(new PizzaPicture(scene, ovenD, DEPTH_OVEN + 1));
    const smallPizzaZone = cfg.zones.find((z) => z.action === 'small_oven');
    const smallPizzaD = smallPizzaZone ? Math.min(smallPizzaZone.width * bg.width, smallPizzaZone.height * bg.height) * 0.66 : 75;
    this.smallPizzaPic = new PizzaPicture(scene, smallPizzaD, DEPTH_OVEN + 1);
    const plateZones = cfg.zones.filter((z) => z.action === 'plate').sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const plateD = plateZones.length ? Math.min(...plateZones.map((z) => z.width * bg.width)) * 0.86 : 90; // the approved mockup's pizza covers about 90% of the plate's width
    this.plateSize = plateD;
    for (let i = 0; i < s.plates.length; i++) {
      this.platePics.push(new PizzaPicture(scene, plateD, DEPTH_ITEMS, 0.5));
      this.plateShadow.push(scene.add.ellipse(0, 0, plateD * 0.95, plateD * 0.3, 0x000000, 0.22).setDepth(DEPTH_ITEMS - 2).setVisible(false));
      this.plateItem.push(-1);
      this.plateSince.push(0);
    }
  }

  // ---------------------------------------------------------------- layout helpers

  private bgX(x: number): number {
    return this.bg.x + x * this.px;
  }
  private bgY(y: number): number {
    return this.bg.y + y * this.px;
  }
  /** Display scale of a station sprite: its configured width over the sheet frame width. */
  private k(name: keyof PizzaConfig['stations'], m: SheetMeta): number {
    const st = this.cfg.stations[name];
    const frameW = st.half ? m.frameWidth : m.frameWidth;
    // Fryer halves share one display width: scale from the pair's combined packed width.
    if (name === 'fryerFries' || name === 'fryerWings') return (st.width * this.px) / (SHEETS.fryer_fries.frameWidth + SHEETS.fryer_wings.frameWidth);
    return (st.width * this.px) / frameW;
  }
  /** Centre of a zone in logical px. */
  spot(z: PizzaZone): Spot {
    return { x: this.bg.x + (z.x + z.width / 2) * this.bg.width, y: this.bg.y + (z.y + z.height / 2) * this.bg.height };
  }
  zoneById(id: string): PizzaZone | undefined {
    return this.cfg.zones.find((z) => z.id === id);
  }
  boardSpot(i: number): Spot | null {
    const z = this.cfg.zones.find((q) => q.action === 'board' && q.index === i);
    return z ? this.spot(z) : null;
  }
  ovenSlotSpot(i: number): Spot | null {
    const z = this.cfg.zones.find((q) => q.action === 'oven' && (q.index ?? 0) === i);
    return z ? this.spot(z) : null;
  }
  smallPizzaOvenSpot(): Spot | null {
    const z = this.cfg.zones.find((q) => q.action === 'small_oven');
    return z ? this.spot(z) : null;
  }

  private buildStations(): void {
    // The supplied kitchen art already contains all ovens and stations. Keep it unchanged;
    // gameplay objects (pizza, progress ring and plates) are layered separately.
    // Door-only sprites: the door area of each oven sheet is cropped and laid over the painted oven mouth.
    this.ovenBig = this.makeDoor(OVEN_DOORS.big);
    this.ovenSmall = this.makeDoor(OVEN_DOORS.small);
    this.fryer = [];
    this.fryerSince = [];
    this.ice = undefined;
  }

  private makeDoor(d: DoorBox): Phaser.GameObjects.Sprite | undefined {
    const key = doorKey(d.sheet);
    if (!this.scene.textures.exists(key)) return undefined;
    const u = this.bg.width / DOOR_ART_W;
    const sp = this.scene.add.sprite(this.bg.x + d.x * u, this.bg.y + d.y * u, key, SHEETS[d.sheet].closedFrame ?? 0).setOrigin(0, 0).setDepth(DEPTH_OVEN + 2);
    sp.setScale((d.w * u) / d.crop.w).setVisible(false);
    return sp;
  }

  /** Show the door sprite only while it is closed or moving; the painted open mouth is used while it is open. */
  private applyDoor(sp: Phaser.GameObjects.Sprite | undefined, m: SheetMeta, door: OvenDoorMachine, state: DoorState): void {
    if (!sp) return;
    if (state === 'open') {
      sp.setVisible(false);
      return;
    }
    const frame = state === 'closed' ? m.closedFrame ?? 0 : state === 'closing' ? clipIndex(m.clips.close, door.progress) : clipIndex(m.clips.open, door.progress);
    sp.setFrame(frame).setVisible(true);
  }

  private ring(key: string, x: number, y: number, r: number): Ring {
    let g = this.rings.get(key);
    if (!g) {
      g = this.ringFor(x, y, r);
      this.rings.set(key, g);
    }
    return g;
  }

  private progress(t: number, readyAfter: number, burnWindow: number, phase: CookPhase): number {
    return phase === 'cooking' ? Math.min(1, t / readyAfter) : this.s.burnFraction(t, readyAfter, burnWindow);
  }

  // ---------------------------------------------------------------- per frame

  sync(): void {
    const now = this.scene.time.now;
    const dt = this.lastClock === 0 ? 0 : (now - this.lastClock) / 1000;
    this.lastClock = now;
    this.syncBoards(now);
    this.syncBigOven(dt, now);
    this.syncSmallPizzaOven(now);
    this.applyDoor(this.ovenSmall, SHEETS.oven_small, this.smallDoor, this.smallDoor.update(dt, ovenDoorTarget([this.s.smallPizzaOven])));
    this.syncPlates(now);
    this.syncSmallOven(dt, now);
    this.syncFryer(now);
    this.syncIce(now);
  }

  private syncBoards(now: number): void {
    this.s.boards.forEach((b, i) => {
      const pic = this.boards[i];
      const at = this.boardSpot(i);
      const item = b.item;
      const ring = this.ring(`board${i}`, at?.x ?? 0, at?.y ?? 0, 18);
      if (!item || !at || item.status === 'baking') {
        pic.hide();
        ring.show(null, 0, now);
        return;
      }
      pic.setPos(at.x, at.y);
      pic.show(item, 'top', item.status === 'baked' ? item.bakedPhase : null);
      // A finished, unbaked pizza shows a small ring-free hint by being brighter; only a baked pizza that is getting too dark warns.
      if (item.status === 'baked' && (item.bakedPhase === 'warning' || item.bakedPhase === 'danger')) ring.setPosition(at.x, at.y - 40).show(item.bakedPhase, 1, now);
      else ring.show(null, 0, now);
    });
  }

  private syncBigOven(dt: number, now: number): void {
    // Two slots in the large brick oven; its doors are part of the supplied background art.
    this.applyDoor(this.ovenBig, SHEETS.oven_big, this.bigDoor, this.bigDoor.update(dt, ovenDoorTarget(this.s.ovens)));
    this.s.ovens.forEach((o, i) => {
      const pic = this.ovenPics[i];
      const at = this.ovenSlotSpot(i);
      const ring = this.ring(`oven${i}`, at?.x ?? 0, at?.y ?? 0, 20);
      const item = o ? this.s.boards[o.board]?.item : null;
      if (!o || !at || !item) {
        pic.hide();
        ring.show(null, 0, now);
        this.lastPhase.ovens[i] = null;
        return;
      }
      pic.setPos(at.x, at.y);
      pic.show(item, 'oven', o.phase);
      ring.setPosition(at.x, at.y - 48);
      ring.show(o.phase, this.progress(o.t, this.cfg.timed.pizza.readyAfter, this.cfg.timed.pizza.burnWindow, o.phase), now);
      if (this.lastPhase.ovens[i] !== o.phase && o.phase === 'ready' && !SaveSystem.reduceMotion()) this.fx.burst(at.x, at.y, 0xfff1b8, 6, 30, 400);
      this.lastPhase.ovens[i] = o.phase;
    });
  }

  /** Cooked pizzas remain visible on their assigned serving plate until the player taps it. */
  private syncSmallPizzaOven(now: number): void {
    const item = this.s.smallPizzaOven ? this.s.boards[this.s.smallPizzaOven.board]?.item : null;
    const at = this.smallPizzaOvenSpot();
    const pic = this.smallPizzaPic;
    const ring = this.ring('smallPizzaOven', at?.x ?? 0, at?.y ?? 0, 18);
    if (!item || !this.s.smallPizzaOven || !at || !pic) {
      pic?.hide();
      ring.show(null, 0, now);
      return;
    }
    const o = this.s.smallPizzaOven;
    pic.setPos(at.x, at.y);
    pic.show(item, 'oven', o.phase);
    ring.setPosition(at.x, at.y - 35);
    ring.show(o.phase, this.progress(o.t, this.cfg.timed.pizza.readyAfter, this.cfg.timed.pizza.burnWindow, o.phase), now);
  }

  private syncPlates(now: number): void {
    const zones = this.cfg.zones.filter((z) => z.action === 'plate').sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    this.s.plates.forEach((item, i) => {
      const pic = this.platePics[i];
      const zone = zones[i];
      if (!pic || !zone || !item) {
        pic?.hide();
        this.plateShadow[i]?.setVisible(false);
        this.plateItem[i] = -1;
        return;
      }
      const at = this.spot(zone);
      const t = this.scene.time.now;
      const reduce = SaveSystem.reduceMotion();
      if (this.plateItem[i] !== item.id) {
        this.plateItem[i] = item.id;
        this.plateSince[i] = t;
      }
      const age = t - this.plateSince[i];
      const D = this.plateSize;
      // Floats like the diner's served food (ItemView.markReady): a little landing bounce, then a gentle 3 px bob on a ~1.8 s cycle while it waits.
      // The pizza stays over the plate's inner area; the contact shadow stays on the plate and tightens as the pizza rises. No glow ring.
      const land = reduce ? 1 : Math.min(1, age / 240);
      const k = reduce ? 1 : Phaser.Math.Easing.Cubic.Out(land);
      const wave = reduce ? 0.5 : 0.5 - 0.5 * Math.cos(((t + i * 330) / 1800) * Math.PI * 2); // 0..1, each plate out of step
      const bob = -3 * wave;
      const bounce = reduce || age > 300 ? 0 : -8 * Math.sin(Math.min(1, age / 300) * Math.PI);
      const lift = D * 0.05;
      const rise = lift - bob - bounce; // px above the resting spot
      pic.setPos(at.x, at.y + D * 0.02 - rise - (1 - k) * D * 0.25);
      pic.box.setAlpha(reduce ? 1 : Math.min(1, age / 120));
      pic.show(item, 'top', item.bakedPhase);
      pic.setSquish(1, 1);
      const sh = 1 - Math.min(0.12, Math.max(0, rise - lift) * 0.02 + 0.0); // a higher pizza casts a slightly smaller, lighter shadow
      this.plateShadow[i].setVisible(true).setPosition(at.x, at.y + D * 0.07).setScale(sh, sh).setAlpha(0.18 * k * (1 - Math.max(0, rise - lift) * 0.03));
    });
  }

  private syncSmallOven(dt: number, now: number): void {
    const m = SHEETS.oven_small;
    const st = this.cfg.stations.ovenSmall;
    const k = this.k('ovenSmall', m);
    this.s.smallOven.forEach((t, i) => {
      const x = this.bgX(st.x) + m.frameWidth * k * (0.3 + 0.4 * i);
      const y = this.bgY(st.y) + m.frameHeight * k * 0.55;
      const ring = this.ring(`small${i}`, x, y - 36, 17);
      let pic = this.smallPics[i] ?? null;
      if (!t) {
        pic?.img.setVisible(false);
        ring.show(null, 0, now);
        return;
      }
      const name = t.phase === 'cooking' ? 'raw' : t.phase === 'ready' ? 'ready' : t.phase === 'burnt' ? 'burnt' : 'overcooking';
      const key = `${t.dish}_${name}`;
      if (!pic) pic = this.smallPics[i] = { img: this.scene.add.image(x, y, atlasKey('sides_items'), key).setDepth(DEPTH_ITEMS), key };
      if (pic.key !== key && hasFrame(this.scene, atlasKey('sides_items'), key)) {
        pic.img.setFrame(key);
        pic.key = key;
      }
      pic.img.setPosition(x, y).setScale(54 / pic.img.height).setVisible(true);
      ring.setPosition(x, y - 36);
      ring.show(t.phase, this.progress(t.t, this.cfg.timed.side.readyAfter, this.cfg.timed.side.burnWindow, t.phase), now);
    });
  }

  private syncFryer(now: number): void {
    const T = this.cfg.timed;
    this.s.fryer.forEach((b, i) => {
      const sp = this.fryer[i];
      if (!sp) return;
      const meta = SHEETS[i === 0 ? 'fryer_fries' : 'fryer_wings'];
      const phase = b ? b.phase : null;
      const rec = this.fryerSince[i];
      if (rec.phase !== phase) {
        rec.phase = phase;
        rec.at = now;
      }
      const t = (now - rec.at) / 1000;
      let frame: number;
      if (!b) frame = meta.clips.idle_empty.from;
      else if (b.phase === 'cooking') frame = t < (meta.clips.intro.to - meta.clips.intro.from + 1) / meta.clips.intro.fps ? clipFrame(meta, 'intro', t) : clipFrame(meta, 'cook_loop', t);
      else if (b.phase === 'ready') frame = clipFrame(meta, 'ready_loop', t);
      else if (b.phase === 'burnt') frame = clipFrame(meta, 'burnt_loop', t);
      else frame = clipFrame(meta, 'overcook_loop', t);
      sp.setFrame(frame);
      const k = sp.scaleX;
      const x = sp.x + meta.frameWidth * k * 0.5;
      const y = sp.y + meta.frameHeight * k * 0.18;
      const ring = this.ring(`fry${i}`, x, y, 17);
      if (!b) return ring.show(null, 0, now);
      const def = i === 1 ? T.wings : T.fries;
      ring.setPosition(x, y);
      ring.show(b.phase, this.progress(b.t, def.readyAfter, def.burnWindow, b.phase), now);
    });
  }

  private syncIce(now: number): void {
    if (!this.ice) return;
    const m = SHEETS.icecream_machine;
    const filling = this.s.ice.find((l) => l && l.phase === 'cooking');
    const full = this.s.ice.some((l) => l && l.phase === 'ready');
    if (filling) {
      const n = m.clips.dispense.to - m.clips.dispense.from + 1;
      this.ice.setFrame(m.clips.dispense.from + Math.min(n - 1, Math.floor((filling.t / this.cfg.ice.fillSeconds) * n)));
    } else this.ice.setFrame(full ? m.clips.done_full.from : m.clips.idle_empty.from);
    this.s.ice.forEach((l, i) => {
      const cup = this.iceCups[i];
      if (!cup) return;
      cup.setVisible(!!l);
      if (l) cup.setFrame(l.phase === 'ready' ? 'icecream_cup_full' : 'icecream_cup_empty');
      const ring = this.ring(`ice${i}`, cup.x, cup.y - 22, 13);
      if (l) ring.setPosition(cup.x, cup.y - 24).show(l.phase, this.progress(l.t, this.cfg.ice.fillSeconds, 1, l.phase), now);
      else ring.show(null, 0, now);
    });
  }

  // ---------------------------------------------------------------- feedback

  /** A small pop where the player tapped, so every tap answers (the model adds its own message when the tap is not allowed). */
  tapFeedback(z: PizzaZone): void {
    if (SaveSystem.reduceMotion()) return;
    const at = this.spot(z);
    this.fx.burst(at.x, at.y, 0xfff1b8, 4, 20, 260);
  }

  /** Sparkle for a perfect bake, drawn with the supplied sparkle and glint art. Reduced motion: shown still for a moment, no movement. */
  sparkle(where: 'oven' | 'small' | 'fryer', index: number): void {
    const at = where === 'oven' ? this.ovenSlotSpot(index) : where === 'fryer' ? this.zoneSpot('fryer', index) : this.zoneSpot('small_oven');
    if (!at) return;
    const atlas = atlasKey('effects');
    if (!this.scene.textures.exists(atlas)) return;
    const frames = ['sparkle_gold_1', 'glint_white', 'sparkle_gold_2', 'glint_white'];
    const offs = [[-22, -18], [20, -24], [-6, -36], [26, -2]];
    frames.forEach((f, i) => {
      const img = this.scene.add.image(at.x + offs[i][0], at.y + offs[i][1], atlas, f).setDepth(DEPTH_ITEMS + 5).setScale(0.55 + 0.1 * (i % 2));
      if (SaveSystem.reduceMotion()) {
        this.scene.time.delayedCall(700, () => img.destroy());
        return;
      }
      img.setAlpha(0).setAngle(i * 20);
      this.scene.tweens.add({ targets: img, alpha: 1, scale: img.scale * 1.25, angle: img.angle + 40, y: img.y - 10, duration: 220, delay: i * 70, yoyo: true, hold: 120, onComplete: () => img.destroy() });
    });
  }

  private zoneSpot(action: string, index?: number): Spot | null {
    const z = this.cfg.zones.find((q) => q.action === action && (index === undefined || q.index === index));
    return z ? this.spot(z) : null;
  }

  ovenFullShake(): void {
    if (this.ovenBig) shake(this.scene, this.ovenBig, this.ovenFullShakeKey, 6, 260);
    for (const p of this.ovenPics) if (p.box.visible) shake(this.scene, p.box, `${this.ovenFullShakeKey}_p`, 5, 260);
  }

  smallPizzaOvenFullShake(): void {
    const pic = this.smallPizzaPic?.box;
    if (pic?.visible) shake(this.scene, pic, `${this.ovenFullShakeKey}_small`, 5, 260);
  }

  wobble(where: 'oven' | 'small' | 'fryer' | 'ice', index: number): void {
    const target = where === 'oven' ? this.ovenPics[index]?.box : where === 'small' && this.s.smallPizzaOven ? this.smallPizzaPic?.box : where === 'small' ? this.smallPics[index]?.img : where === 'fryer' ? this.fryer[index] : this.iceCups[index];
    if (target) shake(this.scene, target, `pz_wobble_${where}_${index}`, 4, 220);
  }

  /** A pizza being dragged to a customer dims on its board (the carried picture follows the finger). */
  setCarried(i: number, carried: boolean): void {
    this.boards[i]?.box.setAlpha(carried ? 0.3 : 1);
  }

  /**
   * Dough rolling: a dough ball flattens into the disc (a quick crossfade), with the flour puff the scene already draws.
   * Purely visual and over in about a quarter of a second: nothing waits for it, so the next tap works at once.
   * Skipped when Reduced Motion is on, or when the ball frame is missing.
   */
  rollDough(i: number): void {
    const pic = this.boards[i]?.box;
    const raw = atlasKey('raw_layers');
    if (!pic || SaveSystem.reduceMotion() || !hasFrame(this.scene, raw, 'dough_ball')) return;
    const ball = this.scene.add.image(pic.x, pic.y, raw, 'dough_ball').setDepth(DEPTH_ITEMS + 1);
    const full = (this.boardDiameter * 0.9) / ball.width;
    ball.setScale(full * 0.55);
    pic.setAlpha(0);
    this.scene.tweens.add({
      targets: ball,
      scale: full * 1.05,
      alpha: 0,
      duration: ROLL_MS,
      ease: 'Quad.Out',
      onUpdate: () => ball.setPosition(pic.x, pic.y),
      onComplete: () => ball.destroy(),
    });
    this.scene.tweens.add({ targets: pic, alpha: 1, duration: ROLL_MS, ease: 'Quad.In', onComplete: () => pic.setAlpha(1) });
  }

  boardPop(i: number): void {
    const b = this.boards[i]?.box;
    if (b) pop(this.scene, b, `pz_board_${i}`, 1.08, 160);
  }

  destroy(): void {
    for (const p of [...this.boards, ...this.ovenPics]) p.box.destroy();
    for (const r of this.rings.values()) r.destroy();
    this.ovenBig?.destroy();
    this.ovenSmall?.destroy();
    this.ice?.destroy();
    this.fryer.forEach((f) => f?.destroy());
    this.iceCups.forEach((c) => c.destroy());
    this.smallPics.forEach((p) => p?.img.destroy());
  }
}

function clipIndex(c: { from: number; to: number }, progress: number): number {
  const n = c.to - c.from + 1;
  return c.from + Math.min(n - 1, Math.floor(progress * n));
}
