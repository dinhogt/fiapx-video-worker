import { GetQueueAttributesCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { WorkerEnv } from '../config/env';
import { APP_ENV_CONFIG } from '../config/tokens';
import {
  dlqMessages,
  videoProcessQueueMessages,
  videoProcessQueueMessagesNotVisible,
} from './registry';

/**
 * Refreshes SQS depth gauges before each `/metrics` scrape (ADR-011 / F4.7).
 */
@Injectable()
export class SqsQueueMetricsService {
  private readonly logger = new Logger(SqsQueueMetricsService.name);
  private readonly client: SQSClient;

  constructor(@Inject(APP_ENV_CONFIG) private readonly env: WorkerEnv) {
    this.client = new SQSClient({
      region: env.AWS_REGION,
      endpoint: env.AWS_ENDPOINT,
      credentials:
        env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.AWS_ACCESS_KEY_ID,
              secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  async refresh(): Promise<void> {
    await Promise.all([
      this.refreshQueue(this.env.VIDEO_PROCESS_QUEUE_URL, 'process'),
      this.refreshQueue(this.env.VIDEO_PROCESS_DLQ_URL, 'dlq'),
    ]);
  }

  private async refreshQueue(
    queueUrl: string,
    kind: 'process' | 'dlq',
  ): Promise<void> {
    try {
      const result = await this.client.send(
        new GetQueueAttributesCommand({
          QueueUrl: queueUrl,
          AttributeNames: [
            'ApproximateNumberOfMessages',
            'ApproximateNumberOfMessagesNotVisible',
          ],
        }),
      );
      const visible = Number(result.Attributes?.ApproximateNumberOfMessages ?? '0');
      const notVisible = Number(
        result.Attributes?.ApproximateNumberOfMessagesNotVisible ?? '0',
      );
      const safeVisible = Number.isFinite(visible) ? visible : 0;
      const safeNotVisible = Number.isFinite(notVisible) ? notVisible : 0;

      if (kind === 'process') {
        videoProcessQueueMessages.set(safeVisible);
        videoProcessQueueMessagesNotVisible.set(safeNotVisible);
      } else {
        dlqMessages.set(safeVisible);
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Failed to refresh SQS metrics for ${kind}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
