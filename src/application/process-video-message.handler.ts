import { Logger } from '@nestjs/common';
import { safeParseMessage, type VideoProcessMessage } from '@dinhogt/fiapx-contracts';
import { decideFailureAction } from '../domain/failure-classification';
import { failureMessageFor } from '../domain/failure-codes';
import type {
  ProcessMessageHandler,
  ProcessMessageInput,
} from '../domain/ports/process-message-handler';
import type { OutputObjectReader } from '../domain/ports/output-object-reader';
import type { VideoEventsPublisher } from '../domain/ports/video-events-publisher';
import type { VideoProcessingPipeline } from '../domain/ports/video-processing-pipeline';
import type { WorkerMetrics } from '../domain/ports/worker-metrics';
import { republishProcessedIfExists } from './republish-processed-if-exists';

export type ProcessVideoMessageHandlerDeps = {
  reader: OutputObjectReader;
  publisher: VideoEventsPublisher;
  pipeline: VideoProcessingPipeline;
  metrics?: WorkerMetrics;
  bucket: string;
};

/**
 * B5 + B3 (F4.5/F4.6): idempotency, processing, permanent vs transient failures,
 * and `video.failed` on the 3rd receive for transient errors.
 */
export class ProcessVideoMessageHandler implements ProcessMessageHandler {
  private readonly logger = new Logger(ProcessVideoMessageHandler.name);

  constructor(private readonly deps: ProcessVideoMessageHandlerDeps) {}

  async handle(input: ProcessMessageInput): Promise<void> {
    let raw: unknown;
    try {
      raw = JSON.parse(input.body) as unknown;
    } catch {
      this.logger.warn('Invalid process message JSON; discarding');
      return;
    }

    const parsed = safeParseMessage(raw);
    if (!parsed.success || parsed.data.type !== 'video.process') {
      this.logger.warn('Invalid video.process envelope; discarding');
      return;
    }

    const message = parsed.data;
    const receiveCount =
      Number.isFinite(input.receiveCount) && input.receiveCount > 0
        ? Math.trunc(input.receiveCount)
        : 1;

    const idempotent = await republishProcessedIfExists(
      {
        reader: this.deps.reader,
        publisher: this.deps.publisher,
        bucket: this.deps.bucket,
      },
      message,
    );
    if (idempotent.status === 'republished') {
      this.logger.log(
        `Idempotent hit for ${message.payload.videoId}: republished video.processed (${idempotent.frameCount} frames)`,
      );
      return;
    }

    const startedAt = new Date().toISOString();
    await this.deps.publisher.publishProcessing({
      videoId: message.payload.videoId,
      userId: message.payload.userId,
      attempt: receiveCount,
      startedAt,
      correlationId: message.correlationId,
      causationId: message.messageId,
      traceparent: message.traceparent,
    });

    const pipelineStarted = Date.now();
    const result = await this.deps.pipeline.process(message);
    if (result.ok) {
      const elapsedSeconds = (Date.now() - pipelineStarted) / 1000;
      this.deps.metrics?.recordProcessingDuration(elapsedSeconds);
      this.deps.metrics?.recordFramesExtracted(result.frameCount);
      await this.deps.publisher.publishProcessed({
        videoId: message.payload.videoId,
        userId: message.payload.userId,
        outputKey: message.payload.outputKey,
        frameCount: result.frameCount,
        zipSizeBytes: result.zipSizeBytes,
        durationMs: result.durationMs,
        completedAt: result.completedAt,
        correlationId: message.correlationId,
        causationId: message.messageId,
        traceparent: message.traceparent,
      });
      this.logger.log(
        `Processed ${message.payload.videoId}: ${result.frameCount} frames in ${Date.now() - pipelineStarted}ms`,
      );
      return;
    }

    const action = decideFailureAction(result.code, receiveCount);
    if (action === 'fail_and_ack') {
      await this.publishFailed(message, result.code, receiveCount);
      this.logger.warn(
        `Failed ${message.payload.videoId} with ${result.code} (receiveCount=${receiveCount}); acking`,
      );
      return;
    }

    this.logger.warn(
      `Transient ${result.code} for ${message.payload.videoId} (receiveCount=${receiveCount}); will retry via VT`,
    );
    throw new Error(`TRANSIENT:${result.code}`);
  }

  private async publishFailed(
    message: VideoProcessMessage,
    code: Parameters<typeof failureMessageFor>[0],
    attempts: number,
  ): Promise<void> {
    await this.deps.publisher.publishFailed({
      videoId: message.payload.videoId,
      userId: message.payload.userId,
      fileName: message.payload.fileName,
      failureCode: code,
      failureMessage: failureMessageFor(code),
      attempts,
      failedAt: new Date().toISOString(),
      correlationId: message.correlationId,
      causationId: message.messageId,
      traceparent: message.traceparent,
    });
  }
}
