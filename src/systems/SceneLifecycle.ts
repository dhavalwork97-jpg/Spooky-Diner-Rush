/**
 * Shared pure-TypeScript lifecycle helpers for Diner, Taco Truck, and Pizza Place scenes.
 * Keeps ad recovery, BLUR pausing, portrait simulation gating, and debug save protection
 * identical across all three restaurants and directly unit-testable without Phaser/WebGL.
 */

export interface AdSdk {
  midgameAd(onStart: () => void): Promise<boolean>;
  rewardedAd(onStart: () => void): Promise<boolean>;
  gameplayStart(): void;
  gameplayStop(): void;
}

export interface AdHost {
  sdk: AdSdk;
  pauseAudio(): void;
  resumeAudio(): void;
  setPaused(paused: boolean): void;
  isClosed(): boolean;
  canResumeGameplay(): boolean;
  reopenFull(): void;
  setNoAdMessage(): void;
  isAlive?: () => boolean;
}

export class AdBreakController {
  private _active = false;
  private _pending = false;
  private afterAd: (() => void)[] = [];

  get active(): boolean {
    return this._active;
  }

  get pending(): boolean {
    return this._pending;
  }

  get busy(): boolean {
    return this._active || this._pending;
  }

  reset(): void {
    this._active = false;
    this._pending = false;
    this.afterAd.length = 0;
  }

  private queueDeferred(then?: () => void): void {
    if (then && this.afterAd.length === 0) this.afterAd.push(then);
  }

  private flushDeferred(): void {
    const queued = this.afterAd.splice(0, 1);
    for (const action of queued) action();
  }

  private onAdStart(host: AdHost): void {
    if (host.isAlive && !host.isAlive()) return;
    this._active = true;
    host.setPaused(true);
    host.pauseAudio();
    host.sdk.gameplayStop();
  }

  private onAdEnd(host: AdHost): void {
    if (!this._active) return;
    this._active = false;
    host.setPaused(false);
    host.resumeAudio();
    if ((!host.isAlive || host.isAlive()) && !host.isClosed() && host.canResumeGameplay()) {
      host.sdk.gameplayStart();
    }
  }

  breakAd(host: AdHost, then?: () => void): Promise<void> {
    this.queueDeferred(then);
    if (this._active || this._pending) return Promise.resolve();
    this._pending = true;
    return Promise.resolve()
      .then(() => host.sdk.midgameAd(() => this.onAdStart(host)))
      .catch(() => false)
      .then(() => {
        this._pending = false;
        this.onAdEnd(host);
        if (!host.isAlive || host.isAlive()) this.flushDeferred();
        else this.afterAd.length = 0;
      });
  }

  reviveWithAd(host: AdHost): Promise<void> {
    if (this._active || this._pending || !host.isClosed()) return Promise.resolve();
    this._pending = true;
    return Promise.resolve()
      .then(() => host.sdk.rewardedAd(() => this.onAdStart(host)))
      .catch(() => false)
      .then((finished) => {
        this._pending = false;
        this.onAdEnd(host);
        if (host.isAlive && !host.isAlive()) {
          this.afterAd.length = 0;
          return;
        }
        if (finished) {
          this.afterAd.length = 0;
          host.reopenFull();
        } else {
          host.setNoAdMessage();
          this.flushDeferred();
        }
      });
  }
}

export function isPortraitBlocked(width: number, height: number): boolean {
  return width < 900 && height > width * 1.1;
}

export interface SimulationGate {
  paused: boolean;
  portrait: boolean;
  storyShowing: boolean;
  adActive?: boolean;
}

export function shouldTickSimulation(gate: SimulationGate): boolean {
  return !gate.paused && !gate.portrait && !gate.storyShowing && !gate.adActive;
}

export interface BlurHost {
  adActive: boolean;
  adPending: boolean;
  paused: boolean;
  panelOpen?: boolean;
  closed: boolean;
  overlayVisible: boolean;
  modalOpen?: boolean;
  isClosed(): boolean;
  isModalOpen?: () => boolean;
  setPaused(paused: boolean): void;
  cancelDrag?: () => void;
  pauseAudio(): void;
  resumeAudio(): void;
  gameplayStop(): void;
  gameplayStart(): void;
  showPausedOverlay(onResume: () => void): void;
  hideOverlay(): void;
}

export function handleSceneBlur(host: BlurHost): boolean {
  if (host.adActive || host.adPending || host.paused || host.panelOpen || host.closed || host.overlayVisible || host.modalOpen) return false;
  host.setPaused(true);
  host.cancelDrag?.();
  host.gameplayStop();
  host.pauseAudio();
  host.showPausedOverlay(() => {
    host.setPaused(false);
    host.hideOverlay();
    host.resumeAudio();
    if (!host.isClosed() && !host.isModalOpen?.()) host.gameplayStart();
  });
  return true;
}

export class DebugSaveGuard<T extends object> {
  private backup: string | null = null;

  get active(): boolean {
    return this.backup !== null;
  }

  capture(data: T): void {
    if (this.backup === null) this.backup = JSON.stringify(data);
  }

  canSave(): boolean {
    return this.backup === null;
  }

  restore(data: T): boolean {
    if (this.backup === null) return false;
    Object.assign(data, JSON.parse(this.backup) as T);
    this.backup = null;
    return true;
  }

  reset(): void {
    this.backup = null;
  }
}
