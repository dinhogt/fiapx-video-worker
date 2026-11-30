import { FAILURE_CODES, failureMessageFor, type FailureCode } from '../../domain/failure-codes';
import { buildFfprobeArgs } from './media-args';
import { runProcess, type ProcessRunResult } from './process-executor';

/** ffprobe timeout per B5 / ADR-014. */
export const FFPROBE_TIMEOUT_MS = 30_000;

export type VideoProbeOk = {
  ok: true;
  durationSeconds: number;
  estimatedFrames: number;
};

export type VideoProbeFail = {
  ok: false;
  code: Extract<FailureCode, 'INVALID_VIDEO' | 'VIDEO_TOO_LONG'>;
  failureMessage: string;
};

export type VideoProbeResult = VideoProbeOk | VideoProbeFail;

export type ProbeAndValidateInput = {
  inputPath: string;
  fps: number;
  maxFrames: number;
  /** Defaults to `ffprobe` on PATH. */
  ffprobePath?: string;
  timeoutMs?: number;
  /** Injectable for unit tests. */
  run?: (
    command: string,
    args: readonly string[],
    options: { timeoutMs: number },
  ) => Promise<ProcessRunResult>;
};

type FfprobeJson = {
  streams?: Array<{ codec_type?: string }>;
  format?: { duration?: string };
};

function invalidVideo(): VideoProbeFail {
  return {
    ok: false,
    code: FAILURE_CODES.INVALID_VIDEO,
    failureMessage: failureMessageFor(FAILURE_CODES.INVALID_VIDEO),
  };
}

function tooLong(): VideoProbeFail {
  return {
    ok: false,
    code: FAILURE_CODES.VIDEO_TOO_LONG,
    failureMessage: failureMessageFor(FAILURE_CODES.VIDEO_TOO_LONG),
  };
}

/**
 * Estimates how many frames will be extracted: `ceil(duration × fps)` (D28 / T04).
 */
export function estimateFrameCount(durationSeconds: number, fps: number): number {
  return Math.ceil(durationSeconds * fps);
}

function parseFfprobeStdout(stdout: string): { durationSeconds: number } | null {
  let parsed: FfprobeJson;
  try {
    parsed = JSON.parse(stdout) as FfprobeJson;
  } catch {
    return null;
  }

  const hasVideoStream = (parsed.streams ?? []).some((s) => s.codec_type === 'video');
  if (!hasVideoStream) {
    return null;
  }

  const raw = parsed.format?.duration;
  const durationSeconds = raw === undefined ? Number.NaN : Number(raw);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }

  return { durationSeconds };
}

/**
 * Runs ffprobe (argv array, no shell) and enforces `MAX_FRAMES` (D28).
 * Permanent failures: `INVALID_VIDEO`, `VIDEO_TOO_LONG`.
 */
export async function probeAndValidateVideo(
  input: ProbeAndValidateInput,
): Promise<VideoProbeResult> {
  const run = input.run ?? runProcess;
  const ffprobePath = input.ffprobePath ?? 'ffprobe';
  const timeoutMs = input.timeoutMs ?? FFPROBE_TIMEOUT_MS;
  const args = buildFfprobeArgs(input.inputPath);

  const result = await run(ffprobePath, args, { timeoutMs });
  if (!result.ok) {
    return invalidVideo();
  }

  const probed = parseFfprobeStdout(result.stdout);
  if (probed === null) {
    return invalidVideo();
  }

  const estimatedFrames = estimateFrameCount(probed.durationSeconds, input.fps);
  if (estimatedFrames > input.maxFrames) {
    return tooLong();
  }

  return {
    ok: true,
    durationSeconds: probed.durationSeconds,
    estimatedFrames,
  };
}
