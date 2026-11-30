import type { SqsQueueMetricsService } from '../../infrastructure/metrics/sqs-queue-metrics.service';
import { MetricsController } from './metrics.controller';

describe('MetricsController (F4.7)', () => {
  it('refreshes SQS gauges then exposes prometheus series', async () => {
    const refresh = jest.fn().mockResolvedValue(undefined);
    const controller = new MetricsController({
      refresh,
    } as unknown as SqsQueueMetricsService);

    const body = await controller.metrics();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(body).toContain('process_cpu');
    expect(body).toContain('video_processing_duration_seconds');
    expect(body).toContain('frames_extracted_total');
    expect(body).toContain('video_process_queue_messages');
    expect(body).toContain('dlq_messages');
  });
});
