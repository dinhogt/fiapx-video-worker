import { Controller, Get, Header } from '@nestjs/common';
import { SqsQueueMetricsService } from '../../infrastructure/metrics/sqs-queue-metrics.service';
import { metricsRegistry } from '../../infrastructure/metrics/registry';

@Controller()
export class MetricsController {
  constructor(private readonly queueMetrics: SqsQueueMetricsService) {}

  @Get('metrics')
  @Header('Content-Type', metricsRegistry.contentType)
  async metrics(): Promise<string> {
    await this.queueMetrics.refresh();
    return metricsRegistry.metrics();
  }
}
