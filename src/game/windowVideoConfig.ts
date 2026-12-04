/** What a restaurant gives its window video: where the glass is on the art, the still and the loop, and the ambient sound that goes with them. */
export interface WindowVideoConfig {
  /** The glass box as fractions of the art. The video is stretched over it; the front layer hides anything outside the glass. */
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** False when the art's own painted window is used as it is (no still, no video). Defaults to true. */
  readonly animated?: boolean;
  readonly stillKey: string;
  readonly stillFile: string;
  readonly videoKey: string;
  readonly videoFiles: readonly string[];
  /** Name of the ambient sound in assets/audio (without extension). */
  readonly ambience: string;
  /** Optional occasional thunder: the clip name in assets/audio, and the seconds into the loop when a lightning flash starts. A thunder roll is
   *  played after one of those flashes, now and then (the same random gap as the Diner's storms), never on every pass of the loop. */
  readonly thunder?: { readonly clip: string; readonly flashes: readonly number[] };
}
