import { createWriteStream } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ZipObjectUploader } from '../../domain/ports/zip-object-uploader';
import { FAILURE_CODES } from '../../domain/failure-codes';
import { extractFramesToZip } from './frame-extraction-pipeline';

function fileUploader(targetPath: string): ZipObjectUploader {
  return {
    beginUpload: () => {
      const body = createWriteStream(targetPath);
      const finishedPromise = new Promise<void>((resolve, reject) => {
        body.on('finish', () => resolve());
        body.on('error', reject);
      });
      return {
        body,
        done: () => finishedPromise,
        abort: async () => {
          body.destroy();
          await rm(targetPath, { force: true });
        },
      };
    },
  };
}

describe('extractFramesToZip (unit)', () => {
  let workDir: string;

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), 'fiapx-extract-'));
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it('returns NO_FRAMES when ffmpeg produces no PNGs', async () => {
    const framesDir = path.join(workDir, 'frames');
    const zipPath = path.join(workDir, 'out.zip');
    await mkdir(framesDir, { recursive: true });
    await writeFile(path.join(workDir, 'input.mp4'), Buffer.from('x'));

    const result = await extractFramesToZip({
      workDir,
      inputPath: path.join(workDir, 'input.mp4'),
      framesDir,
      durationSeconds: 5,
      fps: 1,
      bucket: 'b',
      outputKey: 'output/x.zip',
      uploader: fileUploader(zipPath),
      ffmpegTimeoutMs: 5_000,
      run: () =>
        Promise.resolve({
          ok: true,
          stdout: '',
          stderr: '',
          exitCode: 0,
        }),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(FAILURE_CODES.NO_FRAMES);
    }
  });

  it('maps ffmpeg TIMEOUT', async () => {
    const framesDir = path.join(workDir, 'frames');
    const zipPath = path.join(workDir, 'out.zip');

    const result = await extractFramesToZip({
      workDir,
      inputPath: path.join(workDir, 'input.mp4'),
      framesDir,
      durationSeconds: 5,
      fps: 1,
      bucket: 'b',
      outputKey: 'output/x.zip',
      uploader: fileUploader(zipPath),
      ffmpegTimeoutMs: 100,
      run: () =>
        Promise.resolve({
          ok: false,
          code: 'TIMEOUT',
          stdout: '',
          stderr: 'killed',
          exitCode: null,
          signal: 'SIGKILL',
        }),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(FAILURE_CODES.TIMEOUT);
      expect(result.failureMessage).not.toContain('killed');
    }
  });

  it('maps non-timeout ffmpeg failures to PROCESSING_ERROR', async () => {
    const framesDir = path.join(workDir, 'frames');
    const zipPath = path.join(workDir, 'out.zip');

    const result = await extractFramesToZip({
      workDir,
      inputPath: path.join(workDir, 'input.mp4'),
      framesDir,
      durationSeconds: 5,
      fps: 1,
      bucket: 'b',
      outputKey: 'output/x.zip',
      uploader: fileUploader(zipPath),
      ffmpegTimeoutMs: 5_000,
      run: () =>
        Promise.resolve({
          ok: false,
          code: 'NON_ZERO_EXIT',
          stdout: '',
          stderr: 'boom',
          exitCode: 1,
          signal: null,
        }),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(FAILURE_CODES.PROCESSING_ERROR);
    }
  });
});
