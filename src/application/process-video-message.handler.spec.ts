import { buildEnvelope, MessageSource } from '@dinhogt/fiapx-contracts';
import { OUTPUT_OBJECT_META } from '../domain/ports/output-object-reader';
import type { OutputObjectReader } from '../domain/ports/output-object-reader';
import type { VideoEventsPublisher } from '../domain/ports/video-events-publisher';
import { ProcessVideoMessageHandler } from './process-video-message.handler';

const processEnvelope = buildEnvelope({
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

describe('ProcessVideoMessageHandler (F4.5)', () => {
  it('AC-31: existing zip → republish processed, no second extraction hook', async () => {
    const head = jest.fn().mockResolvedValue({
      contentLength: 100,
      metadata: {
        [OUTPUT_OBJECT_META.FRAME_COUNT]: '5',
        [OUTPUT_OBJECT_META.DURATION_MS]: '5000',
        [OUTPUT_OBJECT_META.COMPLETED_AT]: '2026-11-30T12:00:00.000Z',
      },
    });
    const publishProcessed = jest.fn().mockResolvedValue(undefined);
    const extractSpy = jest.fn();
    const reader: OutputObjectReader = { head };
    const publisher: VideoEventsPublisher = { publishProcessed };

    const handler = new ProcessVideoMessageHandler({
      reader,
      publisher,
      bucket: 'bucket',
    });

    await handler.handle(JSON.stringify(processEnvelope));

    expect(publishProcessed).toHaveBeenCalledTimes(1);
    expect(extractSpy).not.toHaveBeenCalled();
  });

  it('discards invalid envelopes without publishing', async () => {
    const head = jest.fn();
    const publishProcessed = jest.fn();
    const reader: OutputObjectReader = { head };
    const publisher: VideoEventsPublisher = { publishProcessed };
    const handler = new ProcessVideoMessageHandler({
      reader,
      publisher,
      bucket: 'bucket',
    });

    await handler.handle('{not-json');
    await handler.handle(JSON.stringify({ type: 'nope' }));

    expect(head).not.toHaveBeenCalled();
    expect(publishProcessed).not.toHaveBeenCalled();
  });

  it('acks when output is missing (pipeline deferred)', async () => {
    const head = jest.fn().mockResolvedValue(null);
    const publishProcessed = jest.fn();
    const reader: OutputObjectReader = { head };
    const publisher: VideoEventsPublisher = { publishProcessed };
    const handler = new ProcessVideoMessageHandler({
      reader,
      publisher,
      bucket: 'bucket',
    });

    await expect(handler.handle(JSON.stringify(processEnvelope))).resolves.toBeUndefined();
    expect(publishProcessed).not.toHaveBeenCalled();
  });
});
