import { DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { S3InputObjectStore } from './s3-input-object-store';

describe('S3InputObjectStore', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'fiapx-in-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('downloads object body to a file', async () => {
    const send = jest.fn().mockResolvedValue({
      Body: Readable.from([Buffer.from('abc')]),
    });
    const store = new S3InputObjectStore({ client: { send } as never });
    const dest = path.join(dir, 'input.mp4');
    await expect(
      store.downloadToFile({ bucket: 'b', key: 'raw/x.mp4', destinationPath: dest }),
    ).resolves.toBe(true);
    expect(send).toHaveBeenCalledWith(expect.any(GetObjectCommand));
    expect(await readFile(dest, 'utf8')).toBe('abc');
  });

  it('returns false on 404', async () => {
    const error = Object.assign(new Error('missing'), {
      name: 'NoSuchKey',
      $metadata: { httpStatusCode: 404 },
    });
    const send = jest.fn().mockRejectedValue(error);
    const store = new S3InputObjectStore({ client: { send } as never });
    await expect(
      store.downloadToFile({
        bucket: 'b',
        key: 'missing',
        destinationPath: path.join(dir, 'x'),
      }),
    ).resolves.toBe(false);
  });

  it('deletes objects', async () => {
    const send = jest.fn().mockResolvedValue({});
    const store = new S3InputObjectStore({ client: { send } as never });
    await store.deleteObject({ bucket: 'b', key: 'raw/x' });
    expect(send).toHaveBeenCalledWith(expect.any(DeleteObjectCommand));
  });
});
