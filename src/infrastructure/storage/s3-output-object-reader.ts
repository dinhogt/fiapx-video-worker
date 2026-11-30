import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type {
  OutputObjectHead,
  OutputObjectReader,
} from '../../domain/ports/output-object-reader';

export type S3OutputObjectReaderDeps = {
  client: S3Client;
};

/**
 * HeadObject on `output/.../frames.zip` for idempotency (B5 / ADR-004).
 */
export class S3OutputObjectReader implements OutputObjectReader {
  constructor(private readonly deps: S3OutputObjectReaderDeps) {}

  async head(bucket: string, key: string): Promise<OutputObjectHead | null> {
    try {
      const result = await this.deps.client.send(
        new HeadObjectCommand({ Bucket: bucket, Key: key }),
      );
      const metadata: Record<string, string> = {};
      for (const [metaKey, value] of Object.entries(result.Metadata ?? {})) {
        if (typeof value === 'string') {
          metadata[metaKey.toLowerCase()] = value;
        }
      }
      return {
        contentLength: result.ContentLength ?? 0,
        metadata,
      };
    } catch (error: unknown) {
      const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata
        ?.httpStatusCode;
      const name = error instanceof Error ? error.name : '';
      if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
        return null;
      }
      throw error;
    }
  }
}
