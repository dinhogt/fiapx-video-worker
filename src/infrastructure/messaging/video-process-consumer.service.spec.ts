/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/unbound-method */
import {
  ChangeMessageVisibilityCommand,
  DeleteMessageCommand,
  ReceiveMessageCommand,
} from '@aws-sdk/client-sqs';
import { VideoProcessConsumerService, parseReceiveCount } from './video-process-consumer.service';
import type { ProcessMessageHandler } from '../../domain/ports/process-message-handler';
import type { WorkerEnv } from '../config/env';
import { VISIBILITY_TIMEOUT_SECONDS } from './visibility-heartbeat';

const send = jest.fn();

jest.mock('@aws-sdk/client-sqs', () => ({
  SQSClient: jest.fn().mockImplementation(() => ({ send })),
  ReceiveMessageCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'ReceiveMessageCommand',
    input,
  })),
  DeleteMessageCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'DeleteMessageCommand',
    input,
  })),
  ChangeMessageVisibilityCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'ChangeMessageVisibilityCommand',
    input,
  })),
}));

function makeEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    AWS_REGION: 'us-east-1',
    AWS_ENDPOINT: 'http://localhost:4566',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    VIDEO_PROCESS_QUEUE_URL: 'http://localhost:4566/000000000000/fiapx-local-video-process',
    VIDEO_PROCESS_DLQ_URL: 'http://localhost:4566/000000000000/fiapx-local-video-process-dlq',
    ...overrides,
  } as WorkerEnv;
}

function commandsOf(type: string): unknown[] {
  return send.mock.calls
    .map((call: unknown[]) => call[0] as { __type?: string })
    .filter((cmd) => cmd.__type === type);
}

describe('parseReceiveCount', () => {
  it('defaults to 1 and truncates', () => {
    expect(parseReceiveCount(undefined)).toBe(1);
    expect(parseReceiveCount('3')).toBe(3);
    expect(parseReceiveCount('0')).toBe(1);
    expect(parseReceiveCount('x')).toBe(1);
  });
});

describe('VideoProcessConsumerService (F4.1/F4.6)', () => {
  beforeEach(() => {
    send.mockReset();
    jest.mocked(ReceiveMessageCommand).mockClear();
    jest.mocked(DeleteMessageCommand).mockClear();
    jest.mocked(ChangeMessageVisibilityCommand).mockClear();
  });

  it('onModuleInit is a no-op in test env', () => {
    const handler: ProcessMessageHandler = { handle: jest.fn() };
    const consumer = new VideoProcessConsumerService(handler, makeEnv());
    consumer.onModuleInit();
    expect(send).not.toHaveBeenCalled();
  });

  it('polls with MaxNumberOfMessages=1 and ApproximateReceiveCount attrs', async () => {
    const handler: ProcessMessageHandler = { handle: jest.fn(async () => undefined) };
    send.mockResolvedValueOnce({ Messages: [] });
    const consumer = new VideoProcessConsumerService(handler, makeEnv());
    await consumer.pollOnce();

    expect(ReceiveMessageCommand).toHaveBeenCalledWith({
      QueueUrl: 'http://localhost:4566/000000000000/fiapx-local-video-process',
      MaxNumberOfMessages: 1,
      WaitTimeSeconds: 20,
      VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
      MessageSystemAttributeNames: ['ApproximateReceiveCount'],
    });
    expect(handler.handle).not.toHaveBeenCalled();
  });

  it('handles one message with receiveCount, heartbeats VT, then deletes', async () => {
    jest.useFakeTimers();
    const handler: ProcessMessageHandler = {
      handle: jest.fn(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      }),
    };
    send.mockResolvedValue({});
    const consumer = new VideoProcessConsumerService(handler, makeEnv());

    await consumer.processMessage('{"type":"video.process"}', 'rh-1', 2);

    expect(handler.handle).toHaveBeenCalledWith({
      body: '{"type":"video.process"}',
      receiveCount: 2,
    });
    expect(ChangeMessageVisibilityCommand).toHaveBeenCalledWith({
      QueueUrl: 'http://localhost:4566/000000000000/fiapx-local-video-process',
      ReceiptHandle: 'rh-1',
      VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
    });
    expect(commandsOf('DeleteMessageCommand')).toHaveLength(1);
    jest.useRealTimers();
  });

  it('does not delete when the handler throws (retry via VT)', async () => {
    const handler: ProcessMessageHandler = {
      handle: jest.fn(async () => {
        throw new Error('transient');
      }),
    };
    send.mockResolvedValue({});
    const consumer = new VideoProcessConsumerService(handler, makeEnv());

    await expect(consumer.processMessage('{}', 'rh-fail', 1)).rejects.toThrow('transient');
    expect(commandsOf('DeleteMessageCommand')).toHaveLength(0);
  });

  it('pollOnce passes ApproximateReceiveCount to the handler', async () => {
    const handler: ProcessMessageHandler = { handle: jest.fn(async () => undefined) };
    send
      .mockResolvedValueOnce({
        Messages: [
          {
            Body: 'payload',
            ReceiptHandle: 'rh-2',
            Attributes: { ApproximateReceiveCount: '3' },
          },
        ],
      })
      .mockResolvedValue({});
    const consumer = new VideoProcessConsumerService(handler, makeEnv());
    await consumer.pollOnce();
    expect(handler.handle).toHaveBeenCalledWith({ body: 'payload', receiveCount: 3 });
    expect(commandsOf('DeleteMessageCommand')).toHaveLength(1);
  });

  it('skips poll after graceful stop and waits for in-flight job', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const handler: ProcessMessageHandler = {
      handle: jest.fn(async () => {
        await gate;
      }),
    };
    send.mockResolvedValue({});
    const consumer = new VideoProcessConsumerService(handler, makeEnv());
    const job = consumer.processMessage('body', 'rh-inflight', 1);
    const destroy = consumer.onModuleDestroy();
    await expect(consumer.pollOnce()).resolves.toBeUndefined();
    expect(ReceiveMessageCommand).not.toHaveBeenCalled();
    release();
    await job;
    await destroy;
  });

  it('builds client without static credentials when keys are absent', () => {
    expect(
      () =>
        new VideoProcessConsumerService(
          { handle: jest.fn() },
          makeEnv({
            AWS_ACCESS_KEY_ID: undefined,
            AWS_SECRET_ACCESS_KEY: undefined,
          }),
        ),
    ).not.toThrow();
  });
});
