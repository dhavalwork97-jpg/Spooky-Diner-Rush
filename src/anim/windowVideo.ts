import Phaser from 'phaser';
import type { WindowVideoConfig } from '../game/windowVideoConfig';
import type { BackgroundPlacement } from '../kitchen/zones';
import { audio } from '../systems/AudioSystem';
import { fitVideo } from './videoFit';
import { FLASH_THUNDER_DELAY, flashCrossed, nextStormDelay } from './roomFxMath';
import { pageQuery } from '../build/debugTools';

/** Depths: the old back layer is 0; the still 0.8 and the video 0.9 cover its window; haunted glows (2), customers (10) and the front frame (20) stay above. */
const STILL_DEPTH = 0.8;
const VIDEO_DEPTH = 0.9;

/**
 * A restaurant's window video (Taco Truck, Pizza Place). The still (loaded with the scene's other art) covers the old window right away; the muted loop downloads in the
 * background and plays over it. Reduced motion keeps the still only. The video pauses while the tab is hidden. Nothing here is tappable.
 */
export class WindowVideo {
  private video?: Phaser.GameObjects.Video;
  private dead = false;
  private thunderDue = false;
  private firstThunder = true;
  private lastTime = 0;
  private thunderTimer?: Phaser.Time.TimerEvent;
  private watchTimer?: Phaser.Time.TimerEvent;
  private readonly area: { x: number; y: number; width: number; height: number };

  constructor(private readonly scene: Phaser.Scene, bg: BackgroundPlacement, reduced: boolean, private readonly cfg: WindowVideoConfig) {
    const r = cfg.rect;
    // Static window: the art's own painted scene shows through the hole in the front layer.
    if (cfg.animated === false) {
      this.area = { x: 0, y: 0, width: 0, height: 0 };
      return;
    }
    this.area = { x: bg.x + r.x * bg.width, y: bg.y + r.y * bg.height, width: r.width * bg.width, height: r.height * bg.height };
    const a = this.area;
    scene.add.image(a.x, a.y, cfg.stillKey).setOrigin(0, 0).setDisplaySize(a.width, a.height).setDepth(STILL_DEPTH).setName(cfg.stillKey);
    if (reduced) return;
    scene.game.events.on(Phaser.Core.Events.HIDDEN, this.onHidden, this);
    scene.game.events.on(Phaser.Core.Events.VISIBLE, this.onVisible, this);
    scene.load.video(cfg.videoKey, [...cfg.videoFiles], true);
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => this.start());
    scene.load.start();
  }

  private start(): void {
    if (this.dead || !this.scene.cache.video.exists(this.cfg.videoKey)) return;
    const a = this.area;
    const v = this.scene.add.video(a.x, a.y, this.cfg.videoKey).setOrigin(0, 0).setDepth(VIDEO_DEPTH).setName(this.cfg.videoKey);
    fitVideo(this.scene, v, a, () => this.dead);
    v.setMute(true);
    v.play(true);
    this.video = v;
    this.startThunder();
  }

  /**
   * Thunder is occasional, not part of the loop: after a random wait (the Diner's storm gap) the next lightning flash the video shows
   * is followed by a thunder roll, then the wait starts again. ?storm in the address bar makes it come every 8 seconds, for testing.
   */
  private startThunder(): void {
    const t = this.cfg.thunder;
    if (!t || this.dead) return;
    audio.preloadThunder(t.clip);
    this.scheduleThunder();
    this.watchTimer = this.scene.time.addEvent({ delay: 100, loop: true, callback: () => this.watchFlashes() });
  }

  private scheduleThunder(): void {
    if (this.dead) return;
    const test = pageQuery().has('storm');
    const wait = test ? 8 : nextStormDelay(Math.random(), this.firstThunder);
    this.thunderTimer?.remove();
    this.thunderTimer = this.scene.time.delayedCall(wait * 1000, () => {
      this.thunderDue = true;
    });
  }

  private watchFlashes(): void {
    const t = this.cfg.thunder;
    const el = this.video?.video;
    if (!t || !el || this.dead) return;
    const now = el.currentTime;
    const flash = flashCrossed(this.lastTime, now, t.flashes);
    this.lastTime = now;
    if (flash === null || !this.thunderDue || el.paused) return;
    this.thunderDue = false;
    this.firstThunder = false;
    this.scene.time.delayedCall(FLASH_THUNDER_DELAY * 1000, () => {
      if (!this.dead) audio.playThunder(t.clip);
    });
    this.scheduleThunder();
  }

  private onHidden(): void {
    this.video?.setPaused(true);
  }

  private onVisible(): void {
    this.video?.setPaused(false);
  }

  destroy(): void {
    this.dead = true;
    this.thunderTimer?.remove();
    this.watchTimer?.remove();
    this.scene.game.events.off(Phaser.Core.Events.HIDDEN, this.onHidden, this);
    this.scene.game.events.off(Phaser.Core.Events.VISIBLE, this.onVisible, this);
    this.video?.destroy();
    this.video = undefined;
  }
}
