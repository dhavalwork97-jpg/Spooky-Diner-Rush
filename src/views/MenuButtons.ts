import type Phaser from 'phaser';
import { CREAM, INK, MUSTARD, ORANGE, TOMATO } from '../art/builders';
import { SaveSystem } from '../systems/SaveSystem';
import { audio } from '../systems/AudioSystem';

const DEPTH = 850;
const FONT = 'Fredoka, "Baloo 2", system-ui, sans-serif';
/** The one always-visible button: three lines, "Options". Sits under the music button. */
const BTN = { x: 1232, y: 190 };
const HIT = 60;
const R = 28;
/** The dropdown opens to the left of the button, so it never covers the corner sticky note. */
const PANEL = { right: 1186, top: 156, width: 232, row: 60, pad: 10 };
const KINDS = ['shop', 'book', 'restaurants'] as const;
const LABELS: Record<MenuKind, string> = { shop: 'Shop', book: 'Recipe Book', restaurants: 'Restaurants' };

export type MenuKind = 'shop' | 'book' | 'restaurants';

/**
 * One round "Options" button (three lines). Tapping it drops down a small panel with Shop, Recipe Book and
 * Restaurants; picking one, tapping outside or tapping the button again closes it. Keys B, R and T still work.
 * The NEW / UP markers show on the rows, and a red dot on the Options button when any row has one.
 */
export class MenuButtons {
  private btn: Phaser.GameObjects.Container;
  private dot: Phaser.GameObjects.Arc;
  private panel: Phaser.GameObjects.Container;
  private rows: Phaser.GameObjects.Container[] = [];
  private bookBadge!: Phaser.GameObjects.Text;
  private shopBadge!: Phaser.GameObjects.Text;
  private open = false;

  constructor(private scene: Phaser.Scene, private onPress: (kind: MenuKind) => void, hasNewRecipes = false) {
    // --- the Options button ---
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 0.2).fillCircle(0, 4, R);
    g.fillStyle(CREAM, 1).fillCircle(0, 0, R);
    g.lineStyle(4, INK, 1).strokeCircle(0, 0, R);
    const lines = scene.add.graphics();
    lines.lineStyle(5, INK, 1);
    for (const ly of [-9, 0, 9]) lines.lineBetween(-12, ly, 12, ly);
    this.dot = scene.add.circle(20, -20, 8, 0xd9382b).setStrokeStyle(3, INK).setVisible(false);
    this.btn = scene.add.container(BTN.x, BTN.y, [g, lines, this.dot]).setDepth(DEPTH).setSize(HIT, HIT).setInteractive({ useHandCursor: true }).setName('menu_options');
    this.btn.on('pointerdown', () => !SaveSystem.reduceMotion() && this.btn.setScale(0.92));
    this.btn.on('pointerout', () => this.btn.setScale(1));
    this.btn.on('pointerup', () => {
      this.btn.setScale(1);
      audio.play('click');
      this.setOpen(!this.open);
    });

    // --- the dropdown ---
    const h = PANEL.pad * 2 + PANEL.row * KINDS.length;
    const left = PANEL.right - PANEL.width;
    const bg = scene.add.graphics();
    bg.fillStyle(0x000000, 0.25).fillRoundedRect(5, 7, PANEL.width, h, 16);
    bg.fillStyle(CREAM, 1).fillRoundedRect(0, 0, PANEL.width, h, 16);
    bg.lineStyle(4, INK, 1).strokeRoundedRect(0, 0, PANEL.width, h, 16);
    // The panel body catches taps so they never reach the kitchen behind it.
    const body = scene.add.rectangle(0, 0, PANEL.width, h, 0x000000, 0).setOrigin(0).setInteractive();
    this.panel = scene.add.container(left, PANEL.top, [bg, body]).setDepth(DEPTH + 1).setVisible(false);
    KINDS.forEach((kind, i) => {
      const row = scene.add.container(PANEL.width / 2, PANEL.pad + PANEL.row * i + PANEL.row / 2).setName(`menu_${kind}`);
      const hover = scene.add.rectangle(0, 0, PANEL.width - 16, PANEL.row - 6, 0xf2c94c, 0).setInteractive({ useHandCursor: true });
      const icon = scene.add.graphics();
      icon.setPosition(-PANEL.width / 2 + 40, 0).setScale(0.9);
      this.drawIcon(icon, kind);
      const label = scene.add.text(-PANEL.width / 2 + 72, 0, LABELS[kind], { fontFamily: FONT, fontSize: '26px', color: '#2B1B17' }).setOrigin(0, 0.5);
      row.add([hover, icon, label]);
      if (kind === 'shop') {
        this.shopBadge = this.badge(PANEL.width / 2 - 34, 0, 'UP', '#2E8B3E');
        row.add(this.shopBadge);
      }
      if (kind === 'book') {
        this.bookBadge = this.badge(PANEL.width / 2 - 34, 0, 'NEW', '#D94B35');
        this.bookBadge.setVisible(hasNewRecipes);
        row.add(this.bookBadge);
      }
      hover.on('pointerover', () => hover.setFillStyle(0xf2c94c, 0.55));
      hover.on('pointerout', () => hover.setFillStyle(0xf2c94c, 0));
      hover.on('pointerup', () => {
        audio.play('click');
        this.setOpen(false);
        this.onPress(kind);
      });
      this.panel.add(row);
      this.rows.push(row);
    });
    this.syncDot();

    // A tap anywhere else closes the dropdown (the tap itself still goes through, like any menu).
    const outside = (_p: Phaser.Input.Pointer, hit: Phaser.GameObjects.GameObject[]): void => {
      if (this.open && !hit.includes(this.btn) && !hit.some((o) => this.panel.list.includes(o) || this.rows.some((r) => r.list.includes(o)))) this.setOpen(false);
    };
    scene.input.on('pointerdown', outside);
    scene.events.once('shutdown', () => scene.input.off('pointerdown', outside));
  }

  private badge(x: number, y: number, text: string, bg: string): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, text, { fontFamily: 'system-ui, sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#FFF4DC', backgroundColor: bg, padding: { x: 5, y: 3 }, stroke: '#2B1B17', strokeThickness: 2 }).setOrigin(0.5).setVisible(false);
  }

  private setOpen(v: boolean): void {
    this.open = v;
    this.panel.setVisible(v);
  }

  private syncDot(): void {
    this.dot.setVisible(this.bookBadge.visible || this.shopBadge.visible);
  }

  /** Update the Recipe Book's NEW marker when a fresh dish or menu step unlocks. */
  setNewBadge(visible: boolean): void {
    this.bookBadge.setVisible(visible);
    this.syncDot();
  }

  /** Show the Shop's UP marker when an upgrade is affordable or a Chef's Choice perk is unpicked. */
  setShopBadge(visible: boolean): void {
    this.shopBadge.setVisible(visible);
    this.syncDot();
  }

  private drawIcon(g: Phaser.GameObjects.Graphics, kind: MenuKind): void {
    g.lineStyle(3, INK, 1);
    if (kind === 'shop') {
      // a coin stack
      g.fillStyle(MUSTARD, 1).fillEllipse(0, 6, 28, 10).strokeEllipse(0, 6, 28, 10);
      g.fillStyle(MUSTARD, 1).fillEllipse(0, 0, 28, 10).strokeEllipse(0, 0, 28, 10);
      g.fillStyle(MUSTARD, 1).fillEllipse(0, -6, 28, 10).strokeEllipse(0, -6, 28, 10);
    } else if (kind === 'book') {
      // an open book
      g.fillStyle(ORANGE, 1).fillRoundedRect(-17, -13, 34, 26, 4).strokeRoundedRect(-17, -13, 34, 26, 4);
      g.fillStyle(CREAM, 1).fillRect(-14, -10, 13, 20).fillRect(1, -10, 13, 20);
      g.lineBetween(0, -13, 0, 13);
    } else {
      // a little shop front with an awning
      g.fillStyle(CREAM, 1).fillRect(-14, -2, 28, 15).strokeRect(-14, -2, 28, 15);
      g.fillStyle(TOMATO, 1).fillTriangle(-18, -2, 18, -2, 0, -15).strokeTriangle(-18, -2, 18, -2, 0, -15);
      g.fillStyle(ORANGE, 1).fillRect(-4, 3, 8, 10).strokeRect(-4, 3, 8, 10);
    }
  }

  /** Test hook: the Options button, plus the three rows (valid while the dropdown is open), in logical pixels. */
  positions(): { kind: string; x: number; y: number; hit: number }[] {
    return [
      { kind: 'options', x: this.btn.x, y: this.btn.y, hit: HIT },
      ...this.rows.map((r) => ({ kind: r.name.replace('menu_', ''), x: this.panel.x + r.x, y: this.panel.y + r.y, hit: PANEL.row })),
    ];
  }

  get isOpen(): boolean {
    return this.open;
  }
}

/** Hit rectangle of the always-visible Options button in logical pixels, for the "covers no tap zone" tests. */
export const MENU_BUTTON_RECTS = [{ x: BTN.x - HIT / 2, y: BTN.y - HIT / 2, width: HIT, height: HIT }];

/** The open dropdown's rectangle in logical pixels (it opens left of the button, away from the corner note). */
export const MENU_PANEL_RECT = { x: PANEL.right - PANEL.width, y: PANEL.top, width: PANEL.width, height: PANEL.pad * 2 + PANEL.row * KINDS.length };
