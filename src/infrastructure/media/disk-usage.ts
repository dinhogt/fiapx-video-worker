import { readdir, stat } from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Recursively sums file sizes under `root` (symlinks are not followed).
 */
export async function directorySizeBytes(root: string): Promise<number> {
  let total = 0;

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        return;
      }
      throw error;
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (entry.isFile()) {
        const info = await stat(full);
        total += info.size;
      }
    }
  }

  await walk(root);
  return total;
}

export class PeakDiskTracker {
  private peakBytes = 0;

  constructor(private readonly root: string) {}

  get peak(): number {
    return this.peakBytes;
  }

  async sample(): Promise<number> {
    const size = await directorySizeBytes(this.root);
    if (size > this.peakBytes) {
      this.peakBytes = size;
    }
    return size;
  }
}
