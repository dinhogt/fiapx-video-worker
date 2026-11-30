import type { VideoProcessMessage } from '@dinhogt/fiapx-contracts';
import { rm } from 'node:fs/promises';
import * as path from 'node:path';
import { FAILURE_CODES } from '../../domain/failure-codes';
import type { InputObjectStore } from '../../domain/ports/input-object-store';
import { OUTPUT_OBJECT_META } from '../../domain/ports/output-object-reader';
import type {
  PipelineResult,
  VideoProcessingPipeline,
} from '../../domain/ports/video-processing-pipeline';
import type { ZipObjectUploader } from '../../domain/ports/zip-object-uploader';
import { extractFramesToZip } from './frame-extraction-pipeline';
import { buildWorkPaths } from './media-args';
import { probeAndValidateVideo } from './video-probe';

export type DefaultVideoProcessingPipelineDeps = {
  bucket: string;
  workRoot: string;
  maxFrames: number;
  processTimeoutMs: number;
  inputStore: InputObjectStore;
  zipUploader: ZipObjectUploader;
};

/**
 * B5 steps 5–10: download → ffprobe → windowed extract → zip multipart → cleanup.
 */
export class DefaultVideoProcessingPipeline implements VideoProcessingPipeline {
  constructor(private readonly deps: DefaultVideoProcessingPipelineDeps) {}

  async process(message: VideoProcessMessage): Promise<PipelineResult> {
    const extension = extensionFromKey(message.payload.inputKey);
    const paths = buildWorkPaths(
      this.deps.workRoot,
      message.payload.videoId,
      extension,
    );
    const started = Date.now();

    try {
      const downloaded = await this.deps.inputStore.downloadToFile({
        bucket: this.deps.bucket,
        key: message.payload.inputKey,
        destinationPath: paths.inputPath,
      });
      if (!downloaded) {
        return { ok: false, code: FAILURE_CODES.INPUT_NOT_FOUND };
      }

      const probe = await probeAndValidateVideo({
        inputPath: paths.inputPath,
        fps: message.payload.fps,
        maxFrames: this.deps.maxFrames,
      });
      if (!probe.ok) {
        return { ok: false, code: probe.code };
      }

      const completedAt = new Date().toISOString();
      const durationMsEstimate = Math.round(probe.durationSeconds * 1000);
      const extract = await extractFramesToZip({
        workDir: paths.workDir,
        inputPath: paths.inputPath,
        framesDir: paths.framesDir,
        durationSeconds: probe.durationSeconds,
        fps: message.payload.fps,
        bucket: this.deps.bucket,
        outputKey: message.payload.outputKey,
        uploader: this.deps.zipUploader,
        objectMetadata: {
          [OUTPUT_OBJECT_META.FRAME_COUNT]: String(probe.estimatedFrames),
          [OUTPUT_OBJECT_META.DURATION_MS]: String(durationMsEstimate),
          [OUTPUT_OBJECT_META.COMPLETED_AT]: completedAt,
          [OUTPUT_OBJECT_META.USER_ID]: message.payload.userId,
        },
        ffmpegTimeoutMs: this.deps.processTimeoutMs,
      });

      if (!extract.ok) {
        return { ok: false, code: extract.code };
      }

      await this.deps.inputStore
        .deleteObject({
          bucket: this.deps.bucket,
          key: message.payload.inputKey,
        })
        .catch(() => undefined);

      return {
        ok: true,
        frameCount: extract.frameCount,
        zipSizeBytes: extract.zipSizeBytes,
        durationMs: Date.now() - started,
        completedAt,
      };
    } catch {
      return { ok: false, code: FAILURE_CODES.PROCESSING_ERROR };
    } finally {
      await rm(paths.workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function extensionFromKey(inputKey: string): string {
  const ext = path.extname(inputKey).replace(/^\./, '');
  return ext.length > 0 ? ext : 'mp4';
}
