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

/**
 * Publishes worker lifecycle events to SNS `video-events` (B2 / ADR-003).
 */
export interface VideoEventsPublisher {
  publishProcessed(input: PublishProcessedInput): Promise<void>;
}
