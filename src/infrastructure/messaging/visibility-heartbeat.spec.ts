import { ChangeMessageVisibilityCommand } from '@aws-sdk/client-sqs';
import {
  VisibilityHeartbeat,
  VISIBILITY_TIMEOUT_SECONDS,
} from './visibility-heartbeat';

const send = jest.fn();

jest.mock('@aws-sdk/client-sqs', () => ({
  ChangeMessageVisibilityCommand: jest.fn().mockImplementation((input: unknown) => ({
    __type: 'ChangeMessageVisibilityCommand',
    input,
  })),
}));

describe('VisibilityHeartbeat', () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({});
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('extends visibility every interval', async () => {
    const client = { send } as never;
    const heartbeat = new VisibilityHeartbeat(
      client,
      'http://localhost/queue',
      60_000,
    );
    heartbeat.start('rh-1');

    await jest.advanceTimersByTimeAsync(60_000);
    expect(ChangeMessageVisibilityCommand).toHaveBeenCalledWith({
      QueueUrl: 'http://localhost/queue',
      ReceiptHandle: 'rh-1',
      VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
    });
    expect(send).toHaveBeenCalled();

    heartbeat.stop();
    send.mockClear();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it('logs and swallows extend errors', async () => {
    send.mockRejectedValueOnce(new Error('sqs down'));
    const client = { send } as never;
    const heartbeat = new VisibilityHeartbeat(client, 'http://localhost/queue');
    await expect(heartbeat.extend('rh')).resolves.toBeUndefined();
  });
});
