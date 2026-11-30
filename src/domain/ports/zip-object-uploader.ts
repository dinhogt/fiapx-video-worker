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
export interface ZipObjectUploader {
  beginUpload(input: { bucket: string; key: string }): ZipUploadHandle;
}
