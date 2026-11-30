import { FFMPEG_WINDOW_SECONDS } from './media-args';

export type ExtractionWindow = {
  startSeconds: number;
  durationSeconds: number;
  startNumber: number;
};

/**
 * Builds 60 s extraction windows covering `[0, durationSeconds)` (D27).
 * `startNumber` is 1-based and continues across windows.
 */
export function planExtractionWindows(
  durationSeconds: number,
  fps: number,
  windowSeconds: number = FFMPEG_WINDOW_SECONDS,
): ExtractionWindow[] {
  if (!(durationSeconds > 0) || !(fps > 0) || !(windowSeconds > 0)) {
    return [];
  }

  const windows: ExtractionWindow[] = [];
  let startSeconds = 0;
  let startNumber = 1;

  while (startSeconds < durationSeconds) {
    const remaining = durationSeconds - startSeconds;
    const duration = Math.min(windowSeconds, remaining);
    windows.push({ startSeconds, durationSeconds: duration, startNumber });
    const framesInWindow = Math.ceil(duration * fps);
    startNumber += framesInWindow;
    startSeconds += windowSeconds;
  }

  return windows;
}
