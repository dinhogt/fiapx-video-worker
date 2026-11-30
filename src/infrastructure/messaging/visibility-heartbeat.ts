import {
  ChangeMessageVisibilityCommand,
  type SQSClient,
} from '@aws-sdk/client-sqs';
import { Logger } from '@nestjs/common';

const HEARTBEAT_INTERVAL_MS = 60_000;
export const VISIBILITY_TIMEOUT_SECONDS = 120;

/**
 * Extends SQS visibility timeout every 60 s while a job is in flight (B5 / D34).
 */
export class VisibilityHeartbeat {
  private readonly logger = new Logger(VisibilityHeartbeat.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly client: SQSClient,
    private readonly queueUrl: string,
    private readonly intervalMs: number = HEARTBEAT_INTERVAL_MS,
  ) {}

  start(receiptHandle: string): void {
    this.stop();
    this.timer = setInterval(() => {
      void this.extend(receiptHandle);
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async extend(receiptHandle: string): Promise<void> {
    try {
      await this.client.send(
        new ChangeMessageVisibilityCommand({
          QueueUrl: this.queueUrl,
          ReceiptHandle: receiptHandle,
          VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
        }),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Visibility heartbeat failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
