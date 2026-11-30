import { PublishCommand } from '@aws-sdk/client-sns';
import { FAILURE_CODES } from '../../domain/failure-codes';
import { SnsVideoEventsPublisher } from './sns-video-events-publisher';

describe('SnsVideoEventsPublisher', () => {
  it('publishes processed / processing / failed with type attribute', async () => {
    const send = jest.fn().mockResolvedValue({});
    const publisher = new SnsVideoEventsPublisher({
      client: { send } as never,
      topicArn: 'arn:aws:sns:us-east-1:1:events',
    });

    const base = {
      videoId: '22222222-2222-4222-8222-222222222222',
      userId: '11111111-1111-4111-8111-111111111111',
      correlationId: '33333333-3333-4333-8333-333333333333',
      causationId: '44444444-4444-4444-8444-444444444444',
      traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    };

    await publisher.publishProcessing({
      ...base,
      attempt: 2,
      startedAt: '2026-11-30T12:00:00.000Z',
    });
    await publisher.publishProcessed({
      ...base,
      outputKey: 'output/u/v/frames.zip',
      frameCount: 5,
      zipSizeBytes: 100,
      durationMs: 5000,
      completedAt: '2026-11-30T12:00:00.000Z',
    });
    await publisher.publishFailed({
      ...base,
      fileName: 'demo.mp4',
      failureCode: FAILURE_CODES.INVALID_VIDEO,
      failureMessage: 'O arquivo de vídeo é inválido ou está corrompido.',
      attempts: 1,
      failedAt: '2026-11-30T12:00:01.000Z',
    });

    expect(send).toHaveBeenCalledTimes(3);
    const calls = send.mock.calls as unknown as Array<[PublishCommand]>;
    const types = calls.map((call) => {
      const body = JSON.parse(call[0].input.Message ?? '{}') as { type: string };
      return body.type;
    });
    expect(types).toEqual(['video.processing', 'video.processed', 'video.failed']);
    expect(calls[2]?.[0].input.MessageAttributes?.type?.StringValue).toBe('video.failed');
  });
});
