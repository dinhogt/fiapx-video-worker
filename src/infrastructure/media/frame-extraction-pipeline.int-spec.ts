import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ZipObjectUploader } from '../../domain/ports/zip-object-uploader';
import { buildWorkPaths } from './media-args';
import { extractFramesToZip } from './frame-extraction-pipeline';
import { probeAndValidateVideo } from './video-probe';

const execFileAsync = promisify(execFile);
const fixturesDir = path.join(__dirname, '../../../test/fixtures');
const sample5s = path.join(fixturesDir, 'sample-5s.mp4');
const PEAK_LIMIT_BYTES = 50 * 1024 * 1024;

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

async function listZipEntries(zipPath: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync('unzip', ['-Z1', zipPath]);
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    const { stdout } = await execFileAsync('python3', [
      '-c',
      'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print("\\n".join(z.namelist()))',
      zipPath,
    ]);
    return stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }
}

describe('extractFramesToZip integration (F4.4 / D27)', () => {
  let workRoot: string;

  beforeEach(async () => {
    workRoot = await mkdtemp(path.join(os.tmpdir(), 'fiapx-f44-'));
  });

  afterEach(async () => {
    await rm(workRoot, { recursive: true, force: true });
  });

  it('sample-5s.mp4 at 1 fps yields a zip with 5 PNGs and peak /work < 50 MB', async () => {
    const videoId = '11111111-1111-4111-8111-111111111111';
    const paths = buildWorkPaths(workRoot, videoId, 'mp4');
    await mkdir(paths.workDir, { recursive: true });
    await copyFile(sample5s, paths.inputPath);

    const probe = await probeAndValidateVideo({
      inputPath: paths.inputPath,
      fps: 1,
      maxFrames: 3600,
    });
    expect(probe.ok).toBe(true);
    if (!probe.ok) {
      return;
    }

    const zipPath = path.join(workRoot, 'frames.zip');
    const result = await extractFramesToZip({
      workDir: paths.workDir,
      inputPath: paths.inputPath,
      framesDir: paths.framesDir,
      durationSeconds: probe.durationSeconds,
      fps: 1,
      bucket: 'local',
      outputKey: `output/${videoId}/frames.zip`,
      uploader: fileUploader(zipPath),
      ffmpegTimeoutMs: 60_000,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.frameCount).toBe(5);
    expect(result.peakWorkBytes).toBeLessThan(PEAK_LIMIT_BYTES);

    const entries = await listZipEntries(zipPath);
    const pngs = entries.filter((entry) => entry.endsWith('.png'));
    expect(pngs).toHaveLength(5);
    expect(pngs).toEqual([
      'frame_00001.png',
      'frame_00002.png',
      'frame_00003.png',
      'frame_00004.png',
      'frame_00005.png',
    ]);
    expect(result.zipSizeBytes).toBeGreaterThan(0);
  }, 120_000);
});
