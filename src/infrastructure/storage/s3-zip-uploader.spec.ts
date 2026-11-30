import { PassThrough } from 'node:stream';

const done = jest.fn().mockResolvedValue(undefined);
const abort = jest.fn().mockResolvedValue(undefined);

jest.mock('@aws-sdk/lib-storage', () => ({
  Upload: jest.fn().mockImplementation(() => ({ done, abort })),
}));

import { Upload } from '@aws-sdk/lib-storage';
import { S3ZipObjectUploader } from './s3-zip-uploader';

describe('S3ZipObjectUploader', () => {
  beforeEach(() => {
    done.mockClear();
    abort.mockClear();
    jest.mocked(Upload).mockClear();
  });

  it('starts a multipart Upload with PassThrough body', async () => {
    const client = { marker: 's3' } as never;
    const uploader = new S3ZipObjectUploader({ client });
    const handle = uploader.beginUpload({ bucket: 'fiapx', key: 'output/v/frames.zip' });

    expect(handle.body).toBeInstanceOf(PassThrough);
    expect(jest.mocked(Upload)).toHaveBeenCalledWith({
      client,
      params: {
        Bucket: 'fiapx',
        Key: 'output/v/frames.zip',
        Body: handle.body,
        ContentType: 'application/zip',
        Metadata: undefined,
      },
    });


    await handle.done();
    expect(done).toHaveBeenCalled();
    await handle.abort();
    expect(abort).toHaveBeenCalled();
  });
});
