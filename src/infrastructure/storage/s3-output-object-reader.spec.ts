import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { S3OutputObjectReader } from './s3-output-object-reader';

describe('S3OutputObjectReader', () => {
  it('maps HeadObject metadata and content length', async () => {
    const send = jest.fn().mockResolvedValue({
      ContentLength: 99,
      Metadata: { FrameCount: '5', DurationMs: '1000' },
    });
    const reader = new S3OutputObjectReader({ client: { send } as never });

    const head = await reader.head('b', 'output/x.zip');
    expect(send).toHaveBeenCalledWith(expect.any(HeadObjectCommand));
    expect(head).toEqual({
      contentLength: 99,
      metadata: { framecount: '5', durationms: '1000' },
    });
  });

  it('returns null on 404', async () => {
    const error = Object.assign(new Error('missing'), {
      name: 'NotFound',
      $metadata: { httpStatusCode: 404 },
    });
    const send = jest.fn().mockRejectedValue(error);
    const reader = new S3OutputObjectReader({ client: { send } as never });
    await expect(reader.head('b', 'missing')).resolves.toBeNull();
  });

  it('rethrows unexpected errors', async () => {
    const send = jest.fn().mockRejectedValue(new Error('boom'));
    const reader = new S3OutputObjectReader({ client: { send } as never });
    await expect(reader.head('b', 'k')).rejects.toThrow('boom');
  });
});
