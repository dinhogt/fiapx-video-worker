import { buildEnvelope, MessageSource } from '@dinhogt/fiapx-contracts';
import { OUTPUT_OBJECT_META } from '../domain/ports/output-object-reader';
import type { OutputObjectReader } from '../domain/ports/output-object-reader';
import type { VideoEventsPublisher } from '../domain/ports/video-events-publisher';
import { republishProcessedIfExists } from './republish-processed-if-exists';

const processMessage = buildEnvelope({
  type: 'video.process',
  source: MessageSource.VIDEO_SERVICE,
  payload: {
    videoId: '22222222-2222-4222-8222-222222222222',
    userId: '11111111-1111-4111-8111-111111111111',
    inputKey: 'raw/u/v/input.mp4',
    outputKey: 'output/u/v/frames.zip',
    fps: 1,
    fileName: 'demo.mp4',
  },
  correlationId: '33333333-3333-4333-8333-333333333333',
  traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
});

describe('republishProcessedIfExists (F4.5 / ADR-004 / AC-31)', () => {
  it('returns missing when HeadObject finds no zip (no publish)', async () => {
    const head = jest.fn().mockResolvedValue(null);
    const publishProcessed = jest.fn();
    const reader: OutputObjectReader = { head };
    const publisher = {
      publishProcessing: jest.fn(),
      publishProcessed,
      publishFailed: jest.fn(),
    } satisfies VideoEventsPublisher;

    const result = await republishProcessedIfExists(
      { reader, publisher, bucket: 'fiapx' },
      processMessage,
    );

    expect(result).toEqual({ status: 'missing' });
    expect(publishProcessed).not.toHaveBeenCalled();
  });

  it('republishes video.processed from object metadata without reprocessing', async () => {
    const head = jest.fn().mockResolvedValue({
      contentLength: 12_345,
      metadata: {
        [OUTPUT_OBJECT_META.FRAME_COUNT]: '5',
        [OUTPUT_OBJECT_META.DURATION_MS]: '4200',
        [OUTPUT_OBJECT_META.COMPLETED_AT]: '2026-11-30T12:00:00.000Z',
        [OUTPUT_OBJECT_META.USER_ID]: processMessage.payload.userId,
      },
    });
    const publishProcessed = jest.fn().mockResolvedValue(undefined);
    const reader: OutputObjectReader = { head };
    const publisher = {
      publishProcessing: jest.fn(),
      publishProcessed,
      publishFailed: jest.fn(),
    } satisfies VideoEventsPublisher;

    const result = await republishProcessedIfExists(
      { reader, publisher, bucket: 'fiapx' },
      processMessage,
    );

    expect(result).toEqual({
      status: 'republished',
      frameCount: 5,
      zipSizeBytes: 12_345,
    });
    expect(head).toHaveBeenCalledWith('fiapx', processMessage.payload.outputKey);
    expect(publishProcessed).toHaveBeenCalledTimes(1);
    expect(publishProcessed).toHaveBeenCalledWith({
      videoId: processMessage.payload.videoId,
      userId: processMessage.payload.userId,
      outputKey: processMessage.payload.outputKey,
      frameCount: 5,
      zipSizeBytes: 12_345,
      durationMs: 4200,
      completedAt: '2026-11-30T12:00:00.000Z',
      correlationId: processMessage.correlationId,
      causationId: processMessage.messageId,
      traceparent: processMessage.traceparent,
    });
  });
});
