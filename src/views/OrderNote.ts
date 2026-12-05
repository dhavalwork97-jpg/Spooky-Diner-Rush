import Phaser from 'phaser';
import type { OrderNoteData } from '../game/orderNote';
import { audio } from '../systems/AudioSystem';

const FONT = 'Fredoka, "Baloo 2", system-ui, sans-serif';
const PAPER = 0xffe27a;
const INK = 0x2b1b17;
const MAX_LINES = 8;
/** The note is drawn at this fraction of its original 76 px paper size (owner request: smaller); the tap area, badge and panel follow it. */
const SCALE = 0.65;

/**
 * A small sticky note in a kitchen corner. Tap it to open a paper listing what the waiting customers still want cooked
 * (recipe name and how many, ice cream and drinks left out); tap again to close. Read-only: it never touches the game state.
 */
export class OrderNote {
  private badge: Phaser.GameObjects.Container;
  private badgeText: Phaser.GameObjects.Text;
  private panel: Phaser.GameObjects.Container;
  private panelBg: Phaser.GameObjects.Graphics;
  private panelText: Phaser.GameObjects.Text;
  private totalText: Phaser.GameObjects.Text;
  private open = false;
  private sig = '';

  constructor(scene: Phaser.Scene, private x: number, private y: number, private read: () => OrderNoteData, private panelSide: 'right' | 'left' = 'right', private panelDown = false) {
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 0.25).fillRect(-36, -30, 76, 76);
    g.fillStyle(PAPER, 1).fillRect(-38, -38, 76, 76);
    g.fillStyle(0xf2c94c, 1).fillTriangle(38, 38, 12, 38, 38, 12); // curled corner
    g.lineStyle(3, INK, 1).strokeRect(-38, -38, 76, 76);
    g.fillStyle(0xd9382b, 1).fillCircle(0, -34, 7).lineStyle(2, INK, 1).strokeCircle(0, -34, 7); // pin
    g.lineStyle(3, INK, 0.55);
    for (const ly of [-14, 0, 14]) g.beginPath().moveTo(-24, ly).lineTo(14 + (ly === 14 ? -14 : 0), ly).strokePath();
    scene.add.container(x, y, [g]).setDepth(840).setAngle(-5).setScale(SCALE);
    // An invisible rectangle is the tap target (a container's own hit area is offset in this Phaser version).
    scene.add.rectangle(x, y, 92 * SCALE, 92 * SCALE, 0x000000, 0).setDepth(900).setInteractive({ useHandCursor: true }).on('pointerdown', (p: Phaser.Input.Pointer) => this.tap(p));
    // Also catch the tap by position: another interactive object can win the first tap's hit test, and a sticky note should never miss.
    const byPosition = (p: Phaser.Input.Pointer): void => {
      if (Math.abs(p.worldX - this.x) <= 46 * SCALE && Math.abs(p.worldY - this.y) <= 46 * SCALE) this.tap(p);
    };
    scene.input.on('pointerdown', byPosition);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.input.off('pointerdown', byPosition));

    const bg = scene.add.circle(0, 0, 15, 0xd9382b).setStrokeStyle(3, INK);
    this.badgeText = scene.add.text(0, -1, '0', { fontFamily: FONT, fontSize: '20px', color: '#FFF4DC' }).setOrigin(0.5);
    this.badge = scene.add.container(x + 34 * SCALE, y - 36 * SCALE, [bg, this.badgeText]).setDepth(841).setScale(0.85);

    this.panelBg = scene.add.graphics();
    this.panelText = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '26px', color: '#2B1B17', lineSpacing: 8 });
    this.totalText = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '24px', color: '#8A5A00' });
    const title = scene.add.text(0, 0, 'To cook', { fontFamily: FONT, fontSize: '30px', color: '#2B1B17', stroke: '#FFE27A', strokeThickness: 0 });
    this.panel = scene.add.container(0, 0, [this.panelBg, title, this.panelText, this.totalText]).setDepth(842).setVisible(false).setSize(10, 10);
    this.panel.setData('title', title);
    // The paper itself catches taps (so they never reach the kitchen behind it) and closes it.
    this.panelBg.setInteractive(new Phaser.Geom.Rectangle(0, 0, 10, 10), Phaser.Geom.Rectangle.Contains);
    this.panelBg.on('pointerdown', () => this.toggle());
    this.refresh(true);
  }

  private lastTap = -1;
  /** One toggle per physical tap, however many handlers see it. */
  private tap(p: Phaser.Input.Pointer): void {
    const stamp = p.downTime;
    if (stamp === this.lastTap) return;
    this.lastTap = stamp;
    this.toggle();
  }

  private toggle(): void {
    this.open = !this.open;
    audio.play('click');
    this.refresh(true);
  }

  /** Call every frame; it only redraws when the order list changes. */
  update(): void {
    this.refresh(false);
  }

  /** Test hook. */
  get isOpen(): boolean {
    return this.open;
  }
  get lines(): string[] {
    return this.read().lines.map((l) => `${l.name} x${l.count}`);
  }

  private refresh(force: boolean): void {
    const d = this.read();
    const sig = `${this.open}|${d.total}|${d.lines.map((l) => `${l.name}:${l.count}`).join(',')}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.badgeText.setText(String(d.total));
    this.badge.setVisible(d.total > 0);
    this.panel.setVisible(this.open);
    if (!this.open) return;
    const shown = d.lines.slice(0, MAX_LINES);
    const more = d.lines.length - shown.length;
    const rows = shown.map((l) => `${l.name}  ×${l.count}`);
    if (more > 0) rows.push(`+${more} more`);
    this.panelText.setText(d.total === 0 ? 'Nothing to cook right now' : rows.join('\n'));
    this.totalText.setText(d.total === 0 ? '' : `Total to cook: ${d.total}`);
    const w = Math.max(250, Math.ceil(Math.max(this.panelText.width, this.totalText.width, 150)) + 56);
    const h = 64 + this.panelText.height + (d.total === 0 ? 20 : 54);
    const title = this.panel.getData('title') as Phaser.GameObjects.Text;
    title.setPosition(24, 14);
    this.panelText.setPosition(24, 58);
    this.totalText.setPosition(24, 58 + this.panelText.height + 12);
    this.panelBg.clear();
    this.panelBg.fillStyle(0x000000, 0.25).fillRect(5, 8, w, h);
    this.panelBg.fillStyle(PAPER, 1).fillRect(0, 0, w, h);
    this.panelBg.lineStyle(4, INK, 1).strokeRect(0, 0, w, h);
    this.panelBg.input?.hitArea instanceof Phaser.Geom.Rectangle && this.panelBg.input.hitArea.setSize(w, h);
    const px = this.panelSide === 'right' ? this.x + 52 * SCALE : this.x - 52 * SCALE - w;
    // Opens upward from a bottom note and downward from a top note, beside it, so it covers as little of the kitchen as it can.
    const py = this.panelDown ? this.y - 46 * SCALE : this.y - 50 * SCALE - h;
    this.panel.setPosition(Math.max(8, Math.min(px, 1280 - w - 8)), Math.max(8, Math.min(py, 690 - h)));
  }
}
