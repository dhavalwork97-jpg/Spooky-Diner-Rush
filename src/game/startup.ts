/**
 * Which scene follows the loading screen. Pure, so the rule is unit-tested.
 * - ?debug&pizza opens the Pizza Place, ?debug&taco the Taco Truck, plain ?debug the diner (the test scripts expect that).
 * - Everyone else, new or returning, goes straight into the game: there is no title screen or intro video any more.
 *   (Which restaurant opens, and the saved progress, come from the save data in BootScene and GameScene, not from here.)
 */
export type FirstScene = 'Game' | 'Taco' | 'Pizza';

/** The parts of the save that say a player has played before. */
export interface ProgressSave {
  level: number;
  xp: number;
  coins: number;
  seenStory: readonly string[];
}

export const hasSavedProgress = (s: ProgressSave): boolean => s.level > 1 || s.xp > 0 || s.coins > 0 || s.seenStory.length > 0;

export function chooseFirstScene(opts: { debug: boolean; taco: boolean; pizza?: boolean }): FirstScene {
  if (opts.debug) return opts.pizza ? 'Pizza' : opts.taco ? 'Taco' : 'Game';
  return 'Game';
}

/** Scale that makes an image cover the whole screen (the bigger of the two ratios): nothing is stretched, no bars show, only the overflow is cropped. */
export const coverScale = (imgW: number, imgH: number, w = 1280, h = 698): number => Math.max(w / imgW, h / imgH);
