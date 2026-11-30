/* eslint-disable @typescript-eslint/unbound-method */
import { buildEnvelope, MessageSource } from '@dinhogt/fiapx-contracts';
import { FAILURE_CODES, FAILURE_MESSAGES, type FailureCode } from '../domain/failure-codes';
import { OUTPUT_OBJECT_META } from '../domain/ports/output-object-reader';
import type { OutputObjectReader } from '../domain/ports/output-object-reader';
import type { VideoEventsPublisher } from '../domain/ports/video-events-publisher';
import type { VideoProcessingPipeline } from '../domain/ports/video-processing-pipeline';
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

function makePublisher(): VideoEventsPublisher & {
  publishProcessing: jest.Mock;
  publishProcessed: jest.Mock;
  publishFailed: jest.Mock;
} {
  return {
    publishProcessing: jest.fn().mockResolvedValue(undefined),
    publishProcessed: jest.fn().mockResolvedValue(undefined),
    publishFailed: jest.fn().mockResolvedValue(undefined),
  };
}

describe('ProcessVideoMessageHandler (F4.6)', () => {
  it('AC-31: existing zip → republish processed without running pipeline', async () => {
    const head = jest.fn().mockResolvedValue({
      contentLength: 100,
      metadata: {
        [OUTPUT_OBJECT_META.FRAME_COUNT]: '5',
        [OUTPUT_OBJECT_META.DURATION_MS]: '5000',
        [OUTPUT_OBJECT_META.COMPLETED_AT]: '2026-11-30T12:00:00.000Z',
      },
    });
    const reader: OutputObjectReader = { head };
    const publisher = makePublisher();
    const process = jest.fn();
    const pipeline: VideoProcessingPipeline = { process };

    await new ProcessVideoMessageHandler({
      reader,
      publisher,
      pipeline,
      bucket: 'bucket',
    }).handle({ body: JSON.stringify(processEnvelope), receiveCount: 1 });

    expect(publisher.publishProcessed).toHaveBeenCalledTimes(1);
    expect(process).not.toHaveBeenCalled();
    expect(publisher.publishFailed).not.toHaveBeenCalled();
  });

  it('success path: processing → pipeline → processed + metrics', async () => {
    const reader: OutputObjectReader = { head: jest.fn().mockResolvedValue(null) };
    const publisher = makePublisher();
    const recordProcessingDuration = jest.fn();
    const recordFramesExtracted = jest.fn();
    const pipeline: VideoProcessingPipeline = {
      process: jest.fn().mockResolvedValue({
        ok: true,
        frameCount: 5,
        zipSizeBytes: 10,
        durationMs: 100,
        completedAt: '2026-11-30T12:00:00.000Z',
      }),
    };

    await new ProcessVideoMessageHandler({
      reader,
      publisher,
      pipeline,
      metrics: { recordProcessingDuration, recordFramesExtracted },
      bucket: 'bucket',
    }).handle({ body: JSON.stringify(processEnvelope), receiveCount: 1 });

    expect(publisher.publishProcessing).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1 }),
    );
    expect(publisher.publishProcessed).toHaveBeenCalledWith(
      expect.objectContaining({ frameCount: 5 }),
    );
    expect(recordFramesExtracted).toHaveBeenCalledWith(5);
    expect(recordProcessingDuration).toHaveBeenCalled();
    expect(publisher.publishFailed).not.toHaveBeenCalled();
  });

  it.each([
    FAILURE_CODES.INPUT_NOT_FOUND,
    FAILURE_CODES.INVALID_VIDEO,
    FAILURE_CODES.VIDEO_TOO_LONG,
    FAILURE_CODES.NO_FRAMES,
  ] as FailureCode[])(
    'permanent %s → video.failed immediately and ack (no throw)',
    async (code) => {
      const reader: OutputObjectReader = { head: jest.fn().mockResolvedValue(null) };
      const publisher = makePublisher();
      const pipeline: VideoProcessingPipeline = {
        process: jest.fn().mockResolvedValue({ ok: false, code }),
      };

      await expect(
        new ProcessVideoMessageHandler({
          reader,
          publisher,
          pipeline,
          bucket: 'bucket',
        }).handle({ body: JSON.stringify(processEnvelope), receiveCount: 1 }),
      ).resolves.toBeUndefined();

      expect(publisher.publishFailed).toHaveBeenCalledWith(
        expect.objectContaining({
          failureCode: code,
          failureMessage: FAILURE_MESSAGES[code],
          attempts: 1,
        }),
      );
    },
  );

  it.each([FAILURE_CODES.TIMEOUT, FAILURE_CODES.PROCESSING_ERROR] as FailureCode[])(
    'transient %s with receiveCount < 3 → throw (retry via VT)',
    async (code) => {
      const reader: OutputObjectReader = { head: jest.fn().mockResolvedValue(null) };
      const publisher = makePublisher();
      const pipeline: VideoProcessingPipeline = {
        process: jest.fn().mockResolvedValue({ ok: false, code }),
      };

      await expect(
        new ProcessVideoMessageHandler({
          reader,
          publisher,
          pipeline,
          bucket: 'bucket',
        }).handle({ body: JSON.stringify(processEnvelope), receiveCount: 2 }),
      ).rejects.toThrow(`TRANSIENT:${code}`);

      expect(publisher.publishFailed).not.toHaveBeenCalled();
    },
  );

  it.each([FAILURE_CODES.TIMEOUT, FAILURE_CODES.PROCESSING_ERROR] as FailureCode[])(
    'transient %s with receiveCount ≥ 3 → video.failed and ack',
    async (code) => {
      const reader: OutputObjectReader = { head: jest.fn().mockResolvedValue(null) };
      const publisher = makePublisher();
      const pipeline: VideoProcessingPipeline = {
        process: jest.fn().mockResolvedValue({ ok: false, code }),
      };

      await expect(
        new ProcessVideoMessageHandler({
          reader,
          publisher,
          pipeline,
          bucket: 'bucket',
        }).handle({ body: JSON.stringify(processEnvelope), receiveCount: 3 }),
      ).resolves.toBeUndefined();

      expect(publisher.publishFailed).toHaveBeenCalledWith(
        expect.objectContaining({
          failureCode: code,
          failureMessage: FAILURE_MESSAGES[code],
          attempts: 3,
        }),
      );
    },
  );

  it('discards invalid envelopes without publishing', async () => {
    const head = jest.fn();
    const publisher = makePublisher();
    const process = jest.fn();
    await new ProcessVideoMessageHandler({
      reader: { head },
      publisher,
      pipeline: { process },
      bucket: 'bucket',
    }).handle({ body: '{not-json', receiveCount: 1 });

    await new ProcessVideoMessageHandler({
      reader: { head },
      publisher,
      pipeline: { process },
      bucket: 'bucket',
    }).handle({ body: JSON.stringify({ type: 'nope' }), receiveCount: 0 });

    expect(head).not.toHaveBeenCalled();
    expect(publisher.publishProcessing).not.toHaveBeenCalled();
  });
});

