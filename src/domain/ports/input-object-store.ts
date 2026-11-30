/**
 * Downloads / deletes raw input objects under `raw/*` (B5 / IRSA).
 */
export interface InputObjectStore {
  /**
   * Downloads `key` to `destinationPath`.
   * Returns false when the object does not exist (`INPUT_NOT_FOUND`).
   */
  downloadToFile(input: {
    bucket: string;
    key: string;
    destinationPath: string;
  }): Promise<boolean>;

  deleteObject(input: { bucket: string; key: string }): Promise<void>;
}
