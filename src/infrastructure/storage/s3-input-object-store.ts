import {
  DeleteObjectCommand,
  GetObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import type { InputObjectStore } from '../../domain/ports/input-object-store';

export type S3InputObjectStoreDeps = {
  client: S3Client;
};

export class S3InputObjectStore implements InputObjectStore {
  constructor(private readonly deps: S3InputObjectStoreDeps) {}

  async downloadToFile(input: {
    bucket: string;
    key: string;
    destinationPath: string;
  }): Promise<boolean> {
    try {
      const result = await this.deps.client.send(
        new GetObjectCommand({ Bucket: input.bucket, Key: input.key }),
      );
      if (!result.Body) {
        return false;
      }
      await mkdir(path.dirname(input.destinationPath), { recursive: true });
      await pipeline(result.Body as Readable, createWriteStream(input.destinationPath));
      return true;
    } catch (error: unknown) {
      const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata
        ?.httpStatusCode;
      const name = error instanceof Error ? error.name : '';
      if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
        return false;
      }
      throw error;
    }
  }

  async deleteObject(input: { bucket: string; key: string }): Promise<void> {
    await this.deps.client.send(
      new DeleteObjectCommand({ Bucket: input.bucket, Key: input.key }),
    );
  }
}
