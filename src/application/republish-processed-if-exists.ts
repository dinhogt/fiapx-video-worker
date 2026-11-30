import type { VideoProcessMessage } from '@dinhogt/fiapx-contracts';
import {
  OUTPUT_OBJECT_META,
  type OutputObjectReader,
} from '../domain/ports/output-object-reader';
import type { VideoEventsPublisher } from '../domain/ports/video-events-publisher';

export type RepublishResult =
  | { status: 'missing' }
  | { status: 'republished'; frameCount: number; zipSizeBytes: number };

export type RepublishProcessedIfExistsDeps = {
  reader: OutputObjectReader;
  publisher: VideoEventsPublisher;
  bucket: string;
};

/**
 * B5 step 3 / ADR-004 / F4.5: if `outputKey` already exists, republish
 * `video.processed` from object metadata and skip reprocessing (AC-31: no ffmpeg).
 * Duplicate events are absorbed by the video-service inbox (monotonic COMPLETED).
 */
export async function republishProcessedIfExists(
  deps: RepublishProcessedIfExistsDeps,
  message: VideoProcessMessage,
): Promise<RepublishResult> {
  const head = await deps.reader.head(deps.bucket, message.payload.outputKey);
  if (head === null) {
    return { status: 'missing' };
  }

  const frameCount = parsePositiveInt(
    head.metadata[OUTPUT_OBJECT_META.FRAME_COUNT],
    0,
  );
  const durationMs = parsePositiveInt(
    head.metadata[OUTPUT_OBJECT_META.DURATION_MS],
    0,
  );
  const completedAt =
    head.metadata[OUTPUT_OBJECT_META.COMPLETED_AT] ?? new Date().toISOString();
  const userId = head.metadata[OUTPUT_OBJECT_META.USER_ID] ?? message.payload.userId;

  await deps.publisher.publishProcessed({
    videoId: message.payload.videoId,
    userId,
    outputKey: message.payload.outputKey,
    frameCount,
    zipSizeBytes: head.contentLength,
    durationMs,
    completedAt,
    correlationId: message.correlationId,
    causationId: message.messageId,
    traceparent: message.traceparent,
  });

  return {
    status: 'republished',
    frameCount,
    zipSizeBytes: head.contentLength,
  };
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.trunc(value);
}
