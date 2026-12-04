import type { WindowVideoConfig } from '../windowVideoConfig';

/**
 * The Pizza Place's window: a looping night video of the haunted house, gate, moon and bats, shown through the glass (fractions of the 1679x937 art).
 * The glass box was measured from the transparent hole in pizza_front. The video file is cropped to the band of the scene the glass shows
 * (from 5% to 64% down the frame), so it needs no more pixels than that. The still is the same band as one picture and is always drawn first.
 */
export const PIZZA_WINDOW: WindowVideoConfig = {
  rect: { x: 0.1572, y: 0.0786, width: 0.49, height: 0.318 },
  animated: false,
  stillKey: 'pizza_window_still',
  stillFile: 'assets/pizza/window/window_still.webp',
  videoKey: 'pizza_window_loop',
  videoFiles: ['assets/pizza/window/window_loop.webm', 'assets/pizza/window/window_loop.mp4'],
  ambience: 'pizza_ambience',
};
