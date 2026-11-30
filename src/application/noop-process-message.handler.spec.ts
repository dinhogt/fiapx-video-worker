import { NoopProcessMessageHandler } from './noop-process-message.handler';

describe('NoopProcessMessageHandler', () => {
  it('acknowledges without throwing', async () => {
    await expect(new NoopProcessMessageHandler().handle('{}')).resolves.toBeUndefined();
  });
});
