import { S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { PassThrough } from 'node:stream';
import type { ZipObjectUploader, ZipUploadHandle } from '../../domain/ports/zip-object-uploader';

export type S3ZipUploaderDeps = {
  client: S3Client;
};

/**
 * Streams a zip body to S3 via multipart upload (`@aws-sdk/lib-storage`).
 */
export class S3ZipObjectUploader implements ZipObjectUploader {
  constructor(private readonly deps: S3ZipUploaderDeps) {}

  beginUpload(input: {
    bucket: string;
    key: string;
    metadata?: Record<string, string>;
  }): ZipUploadHandle {
    const body = new PassThrough();
    const upload = new Upload({
      client: this.deps.client,
      params: {
        Bucket: input.bucket,
        Key: input.key,
        Body: body,
        ContentType: 'application/zip',
        Metadata: input.metadata,
      },
    });

    return {
      body,
      done: async () => {
        await upload.done();
      },
      abort: async () => {
        await upload.abort();
      },
    };
  }
}
