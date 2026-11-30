import type { FailureCode } from '../failure-codes';

export type PublishProcessingInput = {
  videoId: string;
  userId: string;
  attempt: number;
  startedAt: string;
  correlationId: string;
  causationId: string;
  traceparent: string;
};

export type PublishProcessedInput = {
  videoId: string;
  userId: string;
  outputKey: string;
  frameCount: number;
  zipSizeBytes: number;
  durationMs: number;
  completedAt: string;
  correlationId: string;
  causationId: string;
  traceparent: string;
};

export type PublishFailedInput = {
  videoId: string;
  userId: string;
  fileName: string;
  failureCode: FailureCode;
  failureMessage: string;
  attempts: number;
  failedAt: string;
  correlationId: string;
  causationId: string;
  traceparent: string;
};

/**
 * Publishes worker lifecycle events to SNS `video-events` (B2 / ADR-003).
 */
export interface VideoEventsPublisher {
  publishProcessing(input: PublishProcessingInput): Promise<void>;
  publishProcessed(input: PublishProcessedInput): Promise<void>;
  publishFailed(input: PublishFailedInput): Promise<void>;
}
