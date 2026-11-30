/** What a restaurant gives its window video: where the glass is on the art, the still and the loop, and the ambient sound that goes with them. */
export interface WindowVideoConfig {
  /** The glass box as fractions of the art. The video is stretched over it; the front layer hides anything outside the glass. */
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly stillKey: string;
  readonly stillFile: string;
  readonly videoKey: string;
  readonly videoFiles: readonly string[];
  /** Name of the ambient sound in assets/audio (without extension). */
  readonly ambience: string;
}
