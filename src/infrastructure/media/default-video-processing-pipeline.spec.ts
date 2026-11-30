import { buildEnvelope, MessageSource } from '@dinhogt/fiapx-contracts';
import { FAILURE_CODES } from '../../domain/failure-codes';
import type { InputObjectStore } from '../../domain/ports/input-object-store';
import type { ZipObjectUploader } from '../../domain/ports/zip-object-uploader';
import { DefaultVideoProcessingPipeline } from './default-video-processing-pipeline';

jest.mock('./video-probe', () => ({
  probeAndValidateVideo: jest.fn(),
}));
jest.mock('./frame-extraction-pipeline', () => ({
  extractFramesToZip: jest.fn(),
}));

import { extractFramesToZip } from './frame-extraction-pipeline';
import { probeAndValidateVideo } from './video-probe';

const message = buildEnvelope({
  type: 'video.process',
  source: MessageSource.VIDEO_SERVICE,
  payload: {
    videoId: '22222222-2222-4222-8222-222222222222',
    userId: '11111111-1111-4111-8111-111111111111',
    inputKey: 'raw/u/v/clip.mov',
    outputKey: 'output/u/v/frames.zip',
    fps: 1,
    fileName: 'clip.mov',
  },
  correlationId: '33333333-3333-4333-8333-333333333333',
  traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
});

describe('DefaultVideoProcessingPipeline', () => {
  beforeEach(() => {
    jest.mocked(probeAndValidateVideo).mockReset();
    jest.mocked(extractFramesToZip).mockReset();
  });

  it('returns INPUT_NOT_FOUND when download misses', async () => {
    const inputStore: InputObjectStore = {
      downloadToFile: jest.fn().mockResolvedValue(false),
      deleteObject: jest.fn(),
    };
    const zipUploader: ZipObjectUploader = { beginUpload: jest.fn() };
    const pipeline = new DefaultVideoProcessingPipeline({
      bucket: 'b',
      workRoot: '/tmp/work',
      maxFrames: 3600,
      processTimeoutMs: 1000,
      inputStore,
      zipUploader,
    });

    await expect(pipeline.process(message)).resolves.toEqual({
      ok: false,
      code: FAILURE_CODES.INPUT_NOT_FOUND,
    });
  });

  it('propagates probe failure codes', async () => {
    const inputStore: InputObjectStore = {
      downloadToFile: jest.fn().mockResolvedValue(true),
      deleteObject: jest.fn(),
    };
    jest.mocked(probeAndValidateVideo).mockResolvedValue({
      ok: false,
      code: FAILURE_CODES.INVALID_VIDEO,
      failureMessage: 'x',
    });
    const pipeline = new DefaultVideoProcessingPipeline({
      bucket: 'b',
      workRoot: '/tmp/work',
      maxFrames: 3600,
      processTimeoutMs: 1000,
      inputStore,
      zipUploader: { beginUpload: jest.fn() },
    });

    await expect(pipeline.process(message)).resolves.toEqual({
      ok: false,
      code: FAILURE_CODES.INVALID_VIDEO,
    });
  });

  it('propagates extract failure codes', async () => {
    const inputStore: InputObjectStore = {
      downloadToFile: jest.fn().mockResolvedValue(true),
      deleteObject: jest.fn(),
    };
    jest.mocked(probeAndValidateVideo).mockResolvedValue({
      ok: true,
      durationSeconds: 5,
      estimatedFrames: 5,
    });
    jest.mocked(extractFramesToZip).mockResolvedValue({
      ok: false,
      code: FAILURE_CODES.NO_FRAMES,
      failureMessage: 'x',
      peakWorkBytes: 0,
    });
    const pipeline = new DefaultVideoProcessingPipeline({
      bucket: 'b',
      workRoot: '/tmp/work',
      maxFrames: 3600,
      processTimeoutMs: 1000,
      inputStore,
      zipUploader: { beginUpload: jest.fn() },
    });
    await expect(pipeline.process(message)).resolves.toEqual({
      ok: false,
      code: FAILURE_CODES.NO_FRAMES,
    });
  });

  it('maps unexpected errors to PROCESSING_ERROR', async () => {
    const inputStore: InputObjectStore = {
      downloadToFile: jest.fn().mockRejectedValue(new Error('s3 down')),
      deleteObject: jest.fn(),
    };
    const pipeline = new DefaultVideoProcessingPipeline({
      bucket: 'b',
      workRoot: '/tmp/work',
      maxFrames: 3600,
      processTimeoutMs: 1000,
      inputStore,
      zipUploader: { beginUpload: jest.fn() },
    });
    await expect(pipeline.process(message)).resolves.toEqual({
      ok: false,
      code: FAILURE_CODES.PROCESSING_ERROR,
    });
  });

  it('returns success after extract and deletes input', async () => {
    const deleteObject = jest.fn().mockResolvedValue(undefined);
    const inputStore: InputObjectStore = {
      downloadToFile: jest.fn().mockResolvedValue(true),
      deleteObject,
    };
    jest.mocked(probeAndValidateVideo).mockResolvedValue({
      ok: true,
      durationSeconds: 5,
      estimatedFrames: 5,
    });
    jest.mocked(extractFramesToZip).mockResolvedValue({
      ok: true,
      frameCount: 5,
      zipSizeBytes: 50,
      peakWorkBytes: 10,
    });
    const pipeline = new DefaultVideoProcessingPipeline({
      bucket: 'b',
      workRoot: '/tmp/work',
      maxFrames: 3600,
      processTimeoutMs: 1000,
      inputStore,
      zipUploader: { beginUpload: jest.fn() },
    });

    const result = await pipeline.process(message);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.frameCount).toBe(5);
    }
    expect(deleteObject).toHaveBeenCalledWith({
      bucket: 'b',
      key: message.payload.inputKey,
    });
  });
});
