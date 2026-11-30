/** User-defined metadata stored on `output/.../frames.zip` (S3 keys are lowercased). */
export const OUTPUT_OBJECT_META = {
  FRAME_COUNT: 'framecount',
  DURATION_MS: 'durationms',
  COMPLETED_AT: 'completedat',
  USER_ID: 'userid',
} as const;

export type OutputObjectHead = {
  contentLength: number;
  metadata: Record<string, string>;
};

/**
 * Reads output zip object metadata for worker idempotency (B5 step 3 / ADR-004).
 */
export interface OutputObjectReader {
  head(bucket: string, key: string): Promise<OutputObjectHead | null>;
}
