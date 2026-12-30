/** Every reel's size in px. */
export const FRAME = { width: 1080, height: 1920 };
/** Frames a second of the video. */
export const FPS = 30;
/** Of every svg in the page: whatever is drawn, 1 unit is 1 px of the frame. */
export const VIEW_BOX = `0 0 ${String(FRAME.width)} ${String(FRAME.height)}`;

/** A number with at most so many digits after its point; 3.333 is a second that a scene starts at. */
export const show = (n: number, digits = 3) => String(Number(n.toFixed(digits)));
