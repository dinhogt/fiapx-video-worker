import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { buildEnvelope, MessageSource } from '@dinhogt/fiapx-contracts';
import type {
  PublishFailedInput,
  PublishProcessedInput,
  PublishProcessingInput,
  VideoEventsPublisher,
} from '../../domain/ports/video-events-publisher';

export type SnsVideoEventsPublisherDeps = {
  client: SNSClient;
  topicArn: string;
};

/**
 * Publishes worker events to SNS with message attribute `type` (B2).
 */
export class SnsVideoEventsPublisher implements VideoEventsPublisher {
  constructor(private readonly deps: SnsVideoEventsPublisherDeps) {}

  async publishProcessing(input: PublishProcessingInput): Promise<void> {
    const envelope = buildEnvelope({
      type: 'video.processing',
      source: MessageSource.VIDEO_WORKER,
      payload: {
        videoId: input.videoId,
        userId: input.userId,
        attempt: input.attempt,
        startedAt: input.startedAt,
      },
      correlationId: input.correlationId,
      causationId: input.causationId,
      traceparent: input.traceparent,
    });
    await this.publish(envelope);
  }

  async publishProcessed(input: PublishProcessedInput): Promise<void> {
    const envelope = buildEnvelope({
      type: 'video.processed',
      source: MessageSource.VIDEO_WORKER,
      payload: {
        videoId: input.videoId,
        userId: input.userId,
        outputKey: input.outputKey,
        frameCount: input.frameCount,
        zipSizeBytes: input.zipSizeBytes,
        durationMs: input.durationMs,
        completedAt: input.completedAt,
      },
      correlationId: input.correlationId,
      causationId: input.causationId,
      traceparent: input.traceparent,
    });
    await this.publish(envelope);
  }

  async publishFailed(input: PublishFailedInput): Promise<void> {
    const envelope = buildEnvelope({
      type: 'video.failed',
      source: MessageSource.VIDEO_WORKER,
      payload: {
        videoId: input.videoId,
        userId: input.userId,
        fileName: input.fileName,
        failureCode: input.failureCode,
        failureMessage: input.failureMessage,
        attempts: input.attempts,
        failedAt: input.failedAt,
      },
      correlationId: input.correlationId,
      causationId: input.causationId,
      traceparent: input.traceparent,
    });
    await this.publish(envelope);
  }

  private async publish(envelope: { type: string }): Promise<void> {
    await this.deps.client.send(
      new PublishCommand({
        TopicArn: this.deps.topicArn,
        Message: JSON.stringify(envelope),
        MessageAttributes: {
          type: {
            DataType: 'String',
            StringValue: envelope.type,
          },
        },
      }),
    );
  }
}
