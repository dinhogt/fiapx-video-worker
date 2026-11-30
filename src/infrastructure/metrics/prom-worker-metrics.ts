import type { WorkerMetrics } from '../../domain/ports/worker-metrics';
import { framesExtractedTotal, videoProcessingDurationSeconds } from './registry';

export class PromWorkerMetrics implements WorkerMetrics {
  recordProcessingDuration(seconds: number): void {
    if (Number.isFinite(seconds) && seconds >= 0) {
      videoProcessingDurationSeconds.observe(seconds);
    }
  }

  recordFramesExtracted(count: number): void {
    if (Number.isFinite(count) && count > 0) {
      framesExtractedTotal.inc(count);
    }
  }
}
