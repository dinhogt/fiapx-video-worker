import { PromWorkerMetrics } from './prom-worker-metrics';
import { metricsRegistry } from './registry';

describe('PromWorkerMetrics', () => {
  it('records duration histogram and frames counter', async () => {
    const metrics = new PromWorkerMetrics();
    metrics.recordProcessingDuration(2.5);
    metrics.recordFramesExtracted(5);
    metrics.recordProcessingDuration(-1);
    metrics.recordFramesExtracted(0);

    const body = await metricsRegistry.metrics();
    expect(body).toContain('video_processing_duration_seconds');
    expect(body).toContain('frames_extracted_total');
    expect(body).toMatch(/frames_extracted_total\s+[1-9]/);
  });
});
