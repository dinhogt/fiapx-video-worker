import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { directorySizeBytes, PeakDiskTracker } from './disk-usage';

describe('disk-usage', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'fiapx-disk-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('sums nested file sizes', async () => {
    await mkdir(path.join(root, 'a'));
    await writeFile(path.join(root, 'a', 'f.bin'), Buffer.alloc(100));
    await writeFile(path.join(root, 'b.bin'), Buffer.alloc(50));
    expect(await directorySizeBytes(root)).toBe(150);
  });

  it('tracks peak across samples', async () => {
    const tracker = new PeakDiskTracker(root);
    await writeFile(path.join(root, 'x.bin'), Buffer.alloc(10));
    await tracker.sample();
    await writeFile(path.join(root, 'y.bin'), Buffer.alloc(40));
    await tracker.sample();
    await rm(path.join(root, 'y.bin'));
    await tracker.sample();
    expect(tracker.peak).toBe(50);
  });

  it('treats missing roots as zero', async () => {
    expect(await directorySizeBytes(path.join(root, 'missing'))).toBe(0);
  });
});
