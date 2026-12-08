import type { WindowVideoConfig } from '../windowVideoConfig';

/**
 * The Pizza Place's window: a looping night video of the haunted house, gate, moon and bats, shown through the glass (fractions of the 2752x1536 art).
 * The glass box was measured from the transparent hole in pizza_front. The video file (from pizza_background.mp4) is cropped to the band of the scene the glass shows
 * (from 5% to 69% down the frame, the glass's own shape, so nothing is stretched and the Gemini sparkle is outside it), so it needs no more pixels than that. The still is the same band as one picture and is always drawn first.
 */
export const PIZZA_WINDOW: WindowVideoConfig = {
  rect: { x: 0.1572, y: 0.0786, width: 0.49, height: 0.318 },
  stillKey: 'pizza_window_still',
  stillFile: 'assets/pizza/window/window_still.webp',
  videoKey: 'pizza_window_loop',
  videoFiles: ['assets/pizza/window/window_loop.webm', 'assets/pizza/window/window_loop.mp4'],
  ambience: 'pizza_ambience',
  // Lightning flashes in the clip (seconds); thunder follows one of them now and then, not on every pass of the loop.
  thunder: { clip: 'pizza_thunder', flashes: [2.96, 4.12] },
};
