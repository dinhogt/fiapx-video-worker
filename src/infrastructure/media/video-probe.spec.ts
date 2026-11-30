import * as path from 'node:path';
import { FAILURE_CODES, FAILURE_MESSAGES } from '../../domain/failure-codes';
import {
  estimateFrameCount,
  probeAndValidateVideo,
  type ProbeAndValidateInput,
} from './video-probe';

const fixturesDir = path.join(__dirname, '../../../test/fixtures');
const corruptedPath = path.join(fixturesDir, 'corrupted.mp4');
const sample5sPath = path.join(fixturesDir, 'sample-5s.mp4');

describe('estimateFrameCount (D28)', () => {
  it('uses ceil(duration × fps)', () => {
    expect(estimateFrameCount(5, 1)).toBe(5);
    expect(estimateFrameCount(12 * 60, 5)).toBe(3600);
    expect(estimateFrameCount(5.1, 1)).toBe(6);
    expect(estimateFrameCount(3600.1, 1)).toBe(3601);
  });
});

describe('probeAndValidateVideo (F4.3 / ADR-014 / D28)', () => {
  it('corrupted.mp4 → INVALID_VIDEO (real ffprobe)', async () => {
    const result = await probeAndValidateVideo({
      inputPath: corruptedPath,
      fps: 1,
      maxFrames: 3600,
    });

    expect(result).toEqual({
      ok: false,
      code: FAILURE_CODES.INVALID_VIDEO,
      failureMessage: FAILURE_MESSAGES.INVALID_VIDEO,
    });
    expect(result.ok === false && result.failureMessage).not.toMatch(/ffprobe|moov|Invalid data/i);
  });

  it('sample-5s with low MAX_FRAMES → VIDEO_TOO_LONG (real ffprobe)', async () => {
    // sample-5s is ~5 s; at 1 fps → 5 frames. Cap at 4 to force VIDEO_TOO_LONG.
    const result = await probeAndValidateVideo({
      inputPath: sample5sPath,
      fps: 1,
      maxFrames: 4,
    });

    expect(result).toEqual({
      ok: false,
      code: FAILURE_CODES.VIDEO_TOO_LONG,
      failureMessage: FAILURE_MESSAGES.VIDEO_TOO_LONG,
    });
  });

  it('sample-5s within MAX_FRAMES → ok with duration and estimated frames', async () => {
    const result = await probeAndValidateVideo({
      inputPath: sample5sPath,
      fps: 1,
      maxFrames: 3600,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.durationSeconds).toBeCloseTo(5, 0);
      expect(result.estimatedFrames).toBe(estimateFrameCount(result.durationSeconds, 1));
      expect(result.estimatedFrames).toBeLessThanOrEqual(3600);
    }
  });

  it('maps empty/malformed ffprobe JSON to INVALID_VIDEO', async () => {
    const empty = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run: () =>
        Promise.resolve({
          ok: true,
          stdout: '{}',
          stderr: '',
          exitCode: 0,
        }),
    });
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.code).toBe(FAILURE_CODES.INVALID_VIDEO);
    }

    const malformed = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run: () =>
        Promise.resolve({
          ok: true,
          stdout: 'not-json',
          stderr: '',
          exitCode: 0,
        }),
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.code).toBe(FAILURE_CODES.INVALID_VIDEO);
    }
  });

  it('maps missing video stream to INVALID_VIDEO', async () => {
    const run: ProbeAndValidateInput['run'] = () =>
      Promise.resolve({
        ok: true,
        stdout: JSON.stringify({
          streams: [{ codec_type: 'audio' }],
          format: { duration: '10.0' },
        }),
        stderr: '',
        exitCode: 0,
      });

    const result = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(FAILURE_CODES.INVALID_VIDEO);
    }
  });

  it('maps non-positive duration to INVALID_VIDEO', async () => {
    const run: ProbeAndValidateInput['run'] = () =>
      Promise.resolve({
        ok: true,
        stdout: JSON.stringify({
          streams: [{ codec_type: 'video' }],
          format: { duration: '0' },
        }),
        stderr: '',
        exitCode: 0,
      });

    const result = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(FAILURE_CODES.INVALID_VIDEO);
    }
  });

  it('maps process failure (timeout/spawn) to INVALID_VIDEO without leaking stderr', async () => {
    const run: ProbeAndValidateInput['run'] = () =>
      Promise.resolve({
        ok: false,
        code: 'TIMEOUT',
        stdout: '',
        stderr: 'secret-ffprobe-stderr',
        exitCode: null,
        signal: 'SIGKILL',
      });

    const result = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run,
    });
    expect(result).toEqual({
      ok: false,
      code: FAILURE_CODES.INVALID_VIDEO,
      failureMessage: FAILURE_MESSAGES.INVALID_VIDEO,
    });
    expect(JSON.stringify(result)).not.toContain('secret-ffprobe-stderr');
  });

  it('VIDEO_TOO_LONG when ceil(duration×fps) exceeds maxFrames (injected)', async () => {
    const run: ProbeAndValidateInput['run'] = () =>
      Promise.resolve({
        ok: true,
        stdout: JSON.stringify({
          streams: [{ codec_type: 'video' }],
          format: { duration: '3601' },
        }),
        stderr: '',
        exitCode: 0,
      });

    const result = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run,
    });
    expect(result).toEqual({
      ok: false,
      code: FAILURE_CODES.VIDEO_TOO_LONG,
      failureMessage: FAILURE_MESSAGES.VIDEO_TOO_LONG,
    });
  });

  it('boundary: exactly MAX_FRAMES is accepted', async () => {
    const run: ProbeAndValidateInput['run'] = () =>
      Promise.resolve({
        ok: true,
        stdout: JSON.stringify({
          streams: [{ codec_type: 'video' }],
          format: { duration: '3600' },
        }),
        stderr: '',
        exitCode: 0,
      });

    const result = await probeAndValidateVideo({
      inputPath: '/work/x/input.mp4',
      fps: 1,
      maxFrames: 3600,
      run,
    });
    expect(result).toEqual({
      ok: true,
      durationSeconds: 3600,
      estimatedFrames: 3600,
    });
  });
});
