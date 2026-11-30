import { GetQueueAttributesCommand } from '@aws-sdk/client-sqs';
import type { WorkerEnv } from '../config/env';
import { metricsRegistry } from './registry';
import { SqsQueueMetricsService } from './sqs-queue-metrics.service';

const send = jest.fn();

jest.mock('@aws-sdk/client-sqs', () => ({
  SQSClient: jest.fn().mockImplementation(() => ({ send })),
  GetQueueAttributesCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'GetQueueAttributesCommand',
    input,
  })),
}));

function makeEnv(): WorkerEnv {
  return {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    AWS_REGION: 'us-east-1',
    AWS_ENDPOINT: 'http://localhost:4566',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    VIDEO_PROCESS_QUEUE_URL: 'http://localhost:4566/000000000000/fiapx-local-video-process',
    VIDEO_PROCESS_DLQ_URL: 'http://localhost:4566/000000000000/fiapx-local-video-process-dlq',
  } as WorkerEnv;
}

describe('SqsQueueMetricsService (F4.7)', () => {
  beforeEach(() => {
    send.mockReset();
  });

  it('sets process queue and dlq gauges from GetQueueAttributes', async () => {
    send
      .mockResolvedValueOnce({
        Attributes: {
          ApproximateNumberOfMessages: '7',
          ApproximateNumberOfMessagesNotVisible: '2',
        },
      })
      .mockResolvedValueOnce({
        Attributes: {
          ApproximateNumberOfMessages: '3',
          ApproximateNumberOfMessagesNotVisible: '0',
        },
      });

    const service = new SqsQueueMetricsService(makeEnv());
    await service.refresh();

    expect(GetQueueAttributesCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        QueueUrl: 'http://localhost:4566/000000000000/fiapx-local-video-process',
      }),
    );
    expect(GetQueueAttributesCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        QueueUrl: 'http://localhost:4566/000000000000/fiapx-local-video-process-dlq',
      }),
    );

    const body = await metricsRegistry.metrics();
    expect(body).toMatch(/video_process_queue_messages\s+7/);
    expect(body).toMatch(/video_process_queue_messages_not_visible\s+2/);
    expect(body).toMatch(/dlq_messages\s+3/);
  });

  it('swallows SQS errors and keeps serving metrics', async () => {
    send.mockRejectedValue(new Error('sqs down'));
    const service = new SqsQueueMetricsService(makeEnv());
    await expect(service.refresh()).resolves.toBeUndefined();
  });
});
