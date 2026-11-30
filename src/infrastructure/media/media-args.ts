/** Window length for frame extraction (D27 / T03). */
export const FFMPEG_WINDOW_SECONDS = 60;

/**
 * Builds ffprobe argv (array, never shell). Paths must be under `/work/{videoId}/`
 * — never derived from user `fileName` (ADR-014).
 */
export function buildFfprobeArgs(inputPath: string): string[] {
  return [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=codec_type:format=duration',
    '-of',
    'json',
    inputPath,
  ];
}

export type FfmpegWindowArgsInput = {
  /** Absolute path to the downloaded input (e.g. `/work/{videoId}/input.mp4`). */
  inputPath: string;
  /** Directory for PNG frames (e.g. `/work/{videoId}/frames`). */
  outputDir: string;
  startSeconds: number;
  /** Defaults to {@link FFMPEG_WINDOW_SECONDS}. */
  durationSeconds?: number;
  fps: number;
  startNumber: number;
};

/**
 * Builds ffmpeg argv for one 60 s extraction window (B5 / ADR-014).
 * Arguments are always a string array — never concatenated for a shell.
 */
export function buildFfmpegWindowArgs(input: FfmpegWindowArgsInput): string[] {
  const duration = input.durationSeconds ?? FFMPEG_WINDOW_SECONDS;
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    String(input.startSeconds),
    '-t',
    String(duration),
    '-i',
    input.inputPath,
    '-vf',
    `fps=${input.fps}`,
    '-start_number',
    String(input.startNumber),
    '-y',
    `${input.outputDir}/frame_%05d.png`,
  ];
}

/** Workdir paths keyed by videoId — never by user-controlled fileName. */
export function buildWorkPaths(
  workRoot: string,
  videoId: string,
  extension: string,
): {
  workDir: string;
  inputPath: string;
  framesDir: string;
} {
  const workDir = `${workRoot.replace(/\/$/, '')}/${videoId}`;
  const ext = extension.startsWith('.') ? extension : `.${extension}`;
  return {
    workDir,
    inputPath: `${workDir}/input${ext}`,
    framesDir: `${workDir}/frames`,
  };
}
