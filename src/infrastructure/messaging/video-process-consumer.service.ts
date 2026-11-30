import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { ProcessMessageHandler } from '../../domain/ports/process-message-handler';
import type { WorkerEnv } from '../config/env';
import { APP_ENV_CONFIG, PROCESS_MESSAGE_HANDLER } from '../config/tokens';
import {
  VisibilityHeartbeat,
  VISIBILITY_TIMEOUT_SECONDS,
} from './visibility-heartbeat';

/** D34 / B5: one message per poll, long-poll 20 s. */
const MAX_MESSAGES = 1;
const WAIT_TIME_SECONDS = 20;

@Injectable()
export class VideoProcessConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VideoProcessConsumerService.name);
  private readonly client: SQSClient;
  private stopped = false;
  private loopPromise: Promise<void> | null = null;
  private inFlight: Promise<void> = Promise.resolve();

  constructor(
    @Inject(PROCESS_MESSAGE_HANDLER) private readonly handler: ProcessMessageHandler,
    @Inject(APP_ENV_CONFIG) private readonly env: WorkerEnv,
  ) {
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

  onModuleInit(): void {
    if (this.env.APP_ENV === 'test' || this.env.NODE_ENV === 'test') {
      return;
    }
    this.loopPromise = this.runLoop();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.loopPromise) {
      await this.loopPromise;
    }
    await this.inFlight;
  }

  /** Exposed for unit tests: one receive → handle → delete cycle. */
  async pollOnce(): Promise<void> {
    if (this.stopped) {
      return;
    }
    const received = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: this.env.VIDEO_PROCESS_QUEUE_URL,
        MaxNumberOfMessages: MAX_MESSAGES,
        WaitTimeSeconds: WAIT_TIME_SECONDS,
        VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
        MessageSystemAttributeNames: ['ApproximateReceiveCount'],
      }),
    );
    const message = received.Messages?.[0];
    if (!message?.Body || !message.ReceiptHandle) {
      return;
    }
    const receiveCount = parseReceiveCount(message.Attributes?.ApproximateReceiveCount);
    await this.processMessage(message.Body, message.ReceiptHandle, receiveCount);
  }

  /** Exposed for unit tests: process a body with heartbeat + delete semantics. */
  async processMessage(
    body: string,
    receiptHandle: string,
    receiveCount = 1,
  ): Promise<void> {
    const job = this.runJob(body, receiptHandle, receiveCount);
    this.inFlight = job.catch(() => undefined);
    await job;
  }

  private async runLoop(): Promise<void> {
    while (!this.stopped) {
      try {
        await this.pollOnce();
      } catch (error: unknown) {
        this.logger.warn(
          `Process consumer poll failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        await sleep(1_000);
      }
    }
  }

  private async runJob(
    body: string,
    receiptHandle: string,
    receiveCount: number,
  ): Promise<void> {
    const heartbeat = new VisibilityHeartbeat(
      this.client,
      this.env.VIDEO_PROCESS_QUEUE_URL,
    );
    heartbeat.start(receiptHandle);
    try {
      await this.handler.handle({ body, receiveCount });
      await this.client.send(
        new DeleteMessageCommand({
          QueueUrl: this.env.VIDEO_PROCESS_QUEUE_URL,
          ReceiptHandle: receiptHandle,
        }),
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Process job failed (will retry via VT): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    } finally {
      heartbeat.stop();
    }
  }
}

export function parseReceiveCount(raw: string | undefined): number {
  const value = Number(raw ?? '1');
  if (!Number.isFinite(value) || value < 1) {
    return 1;
  }
  return Math.trunc(value);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
