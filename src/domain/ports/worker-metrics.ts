/**
 * Business metrics recorded by the worker pipeline (ADR-011 / F4.7).
 */
export interface WorkerMetrics {
  recordProcessingDuration(seconds: number): void;
  recordFramesExtracted(count: number): void;
}
