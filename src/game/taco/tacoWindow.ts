import type { WindowVideoConfig } from '../windowVideoConfig';

/**
 * The Taco Truck's window: a looping storm-night video (graveyard, haunted house, lightning, rain) shown through the glass. Fractions of the 2752x1536 art.
 * The video file (the owner's video_20261204_142909_edit.mp4, silent, 960x294) is the 1280x720 clip cropped to the band the glass shows (y 110..502 of 720, no stretch: the glass shape is 3.27:1 like the crop; the clip's corner sparkle mark lies outside it), with a 0.5 s crossfade from its last frames into its first so it loops without a jump. It is stretched over
 * the glass box (the front layer hides whatever lies outside the glass). The still is the same band as one picture: it is always drawn first,
 * so reduced motion, a slow network or a failed video all show the same scene, and the tap pumpkins and combo lights stay on their art.
 */
export const TACO_WINDOW: WindowVideoConfig = {
  rect: { x: 0.233, y: 0.0695, width: 0.557, height: 0.309 },
  stillKey: 'taco_window_still',
  stillFile: 'assets/taco/window/window_still.webp',
  videoKey: 'taco_window_loop',
  videoFiles: ['assets/taco/window/window_loop.webm', 'assets/taco/window/window_loop.mp4'],
  ambience: 'taco_ambience',
  // Lightning flashes in the clip (seconds); thunder follows one of them now and then, not on every pass of the loop.
  thunder: { clip: 'taco_thunder', flashes: [2.17, 3.71, 6.04] },
};

/** Old-clip helper: the cropped band started 10% down the full frame and was 54.5% tall (not used by the current clip, whose band starts 15.3% down). */
export function windowToArt(vx: number, vy: number): { x: number; y: number } {
  const r = TACO_WINDOW.rect;
  // The cropped band starts 10% down the full frame and is 54.5% tall.
  return { x: r.x + vx * r.width, y: r.y + ((vy - 0.1) / 0.545) * r.height };
}
