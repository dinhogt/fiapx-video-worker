import type { Writable } from 'node:stream';

export type ZipUploadHandle = {
  /** Writable body for the streaming zip (piped from archiver). */
  body: Writable;
  /** Resolves when the remote object is fully stored. */
  done: () => Promise<void>;
  /** Abort an in-flight upload (best-effort). */
  abort: () => Promise<void>;
};

/**
 * Port for streaming a zip object to durable storage (S3 multipart in prod).
 */
export type ZipUploadRequest = {
  bucket: string;
  key: string;
  /** S3 user metadata (e.g. framecount, durationms) for idempotent republish. */
  metadata?: Record<string, string>;
};

export interface ZipObjectUploader {
  beginUpload(input: ZipUploadRequest): ZipUploadHandle;
}
