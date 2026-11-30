import { PublishCommand } from '@aws-sdk/client-sns';
import { SnsVideoEventsPublisher } from './sns-video-events-publisher';

describe('SnsVideoEventsPublisher', () => {
  it('publishes video.processed envelope with type attribute', async () => {
    const send = jest.fn().mockResolvedValue({});
    const publisher = new SnsVideoEventsPublisher({
      client: { send } as never,
      topicArn: 'arn:aws:sns:us-east-1:1:events',
    });

    await publisher.publishProcessed({
      videoId: '22222222-2222-4222-8222-222222222222',
      userId: '11111111-1111-4111-8111-111111111111',
      outputKey: 'output/u/v/frames.zip',
      frameCount: 5,
      zipSizeBytes: 100,
      durationMs: 5000,
      completedAt: '2026-11-30T12:00:00.000Z',
      correlationId: '33333333-3333-4333-8333-333333333333',
      causationId: '44444444-4444-4444-8444-444444444444',
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    });

    expect(send).toHaveBeenCalledTimes(1);
    const calls = send.mock.calls as unknown as Array<[PublishCommand]>;
    const command = calls[0]?.[0];
    expect(command).toBeInstanceOf(PublishCommand);
    expect(command?.input.TopicArn).toBe('arn:aws:sns:us-east-1:1:events');
    expect(command?.input.MessageAttributes?.type?.StringValue).toBe('video.processed');
    const body = JSON.parse(command?.input.Message ?? '{}') as {
      type: string;
      source: string;
      payload: { frameCount: number };
    };
    expect(body.type).toBe('video.processed');
    expect(body.source).toBe('video-worker');
    expect(body.payload.frameCount).toBe(5);
  });
});
