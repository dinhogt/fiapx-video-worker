import archiver, { type Archiver, type EntryData } from 'archiver';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, unlink } from 'node:fs/promises';
import * as path from 'node:path';
import type { ZipObjectUploader } from '../../domain/ports/zip-object-uploader';
import { FAILURE_CODES, failureMessageFor, type FailureCode } from '../../domain/failure-codes';
import { PeakDiskTracker } from './disk-usage';
import { buildFfmpegWindowArgs, FFMPEG_WINDOW_SECONDS } from './media-args';
import { runProcess, type ProcessRunResult } from './process-executor';
import { planExtractionWindows } from './window-plan';

export type FrameExtractionSuccess = {
  ok: true;
  frameCount: number;
  zipSizeBytes: number;
  peakWorkBytes: number;
};

export type FrameExtractionFailure = {
  ok: false;
  code: Extract<FailureCode, 'NO_FRAMES' | 'TIMEOUT' | 'PROCESSING_ERROR'>;
  failureMessage: string;
  peakWorkBytes: number;
};

export type FrameExtractionResult = FrameExtractionSuccess | FrameExtractionFailure;

export type FrameExtractionInput = {
  workDir: string;
  inputPath: string;
  framesDir: string;
  durationSeconds: number;
  fps: number;
  bucket: string;
  outputKey: string;
  uploader: ZipObjectUploader;
  /** Optional S3 object metadata for idempotent republish (F4.5). */
  objectMetadata?: Record<string, string>;
  /** Per-window ffmpeg timeout. */
  ffmpegTimeoutMs: number;
  ffmpegPath?: string;
  windowSeconds?: number;
  run?: (
    command: string,
    args: readonly string[],
    options: { timeoutMs: number },
  ) => Promise<ProcessRunResult>;
};

const FRAME_NAME = /^frame_\d{5}\.png$/;

function fail(
  code: FrameExtractionFailure['code'],
  peakWorkBytes: number,
): FrameExtractionFailure {
  return {
    ok: false,
    code,
    failureMessage: failureMessageFor(code),
    peakWorkBytes,
  };
}

async function listFrameFiles(framesDir: string): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(framesDir);
  } catch (error: unknown) {
    const errCode = (error as NodeJS.ErrnoException).code;
    if (errCode === 'ENOENT') {
      return [];
    }
    throw error;
  }
  return names
    .filter((name) => FRAME_NAME.test(name))
    .sort()
    .map((name) => path.join(framesDir, name));
}

/**
 * Appends a PNG into the zip archive and deletes it once the entry is queued (D27).
 */
function appendFrameAndDelete(archive: Archiver, filePath: string): Promise<void> {
  const name = path.basename(filePath);
  return new Promise((resolve, reject) => {
    const onEntry = (entry: EntryData): void => {
      if (entry.name !== name) {
        return;
      }
      archive.off('entry', onEntry);
      unlink(filePath).then(resolve).catch(reject);
    };
    archive.on('entry', onEntry);
    try {
      archive.append(createReadStream(filePath), { name, store: true });
    } catch (error: unknown) {
      archive.off('entry', onEntry);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/**
 * Extracts frames in 60 s windows, streams a store-level zip to object storage,
 * and deletes each PNG after it enters the archive (D27 / B5 / ADR-014).
 */
export async function extractFramesToZip(
  input: FrameExtractionInput,
): Promise<FrameExtractionResult> {
  const run = input.run ?? runProcess;
  const ffmpegPath = input.ffmpegPath ?? 'ffmpeg';
  const windowSeconds = input.windowSeconds ?? FFMPEG_WINDOW_SECONDS;
  const tracker = new PeakDiskTracker(input.workDir);

  await mkdir(input.framesDir, { recursive: true });
  await tracker.sample();

  const upload = input.uploader.beginUpload({
    bucket: input.bucket,
    key: input.outputKey,
    metadata: input.objectMetadata,
  });

  // zlib level 0 + store:true on entries — PNGs are already compressed (B5).
  const archive = archiver('zip', { zlib: { level: 0 } });
  let archiveFailed = false;
  archive.on('error', () => {
    archiveFailed = true;
  });
  archive.pipe(upload.body);

  let frameCount = 0;
  let timedOut = false;
  let processingFailed = false;

  try {
    const windows = planExtractionWindows(
      input.durationSeconds,
      input.fps,
      windowSeconds,
    );

    for (const window of windows) {
      const args = buildFfmpegWindowArgs({
        inputPath: input.inputPath,
        outputDir: input.framesDir,
        startSeconds: window.startSeconds,
        durationSeconds: window.durationSeconds,
        fps: input.fps,
        startNumber: window.startNumber,
      });

      const result = await run(ffmpegPath, args, {
        timeoutMs: input.ffmpegTimeoutMs,
      });
      await tracker.sample();

      if (!result.ok) {
        if (result.code === 'TIMEOUT') {
          timedOut = true;
        } else {
          processingFailed = true;
        }
        break;
      }

      const frames = await listFrameFiles(input.framesDir);
      for (const framePath of frames) {
        await appendFrameAndDelete(archive, framePath);
        frameCount += 1;
        await tracker.sample();
      }
    }

    if (timedOut || processingFailed || archiveFailed || frameCount === 0) {
      await upload.abort().catch(() => undefined);
      try {
        archive.abort();
      } catch {
        // ignore
      }
      if (timedOut) {
        return fail(FAILURE_CODES.TIMEOUT, tracker.peak);
      }
      if (processingFailed || archiveFailed) {
        return fail(FAILURE_CODES.PROCESSING_ERROR, tracker.peak);
      }
      return fail(FAILURE_CODES.NO_FRAMES, tracker.peak);
    }

    await archive.finalize();
    await upload.done();
    await tracker.sample();

    return {
      ok: true,
      frameCount,
      zipSizeBytes: archive.pointer(),
      peakWorkBytes: tracker.peak,
    };
  } catch {
    await upload.abort().catch(() => undefined);
    try {
      archive.abort();
    } catch {
      // ignore
    }
    return fail(FAILURE_CODES.PROCESSING_ERROR, tracker.peak);
  } finally {
    await rm(input.framesDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
