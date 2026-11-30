import { Injectable, Logger } from '@nestjs/common';
import type { ProcessMessageHandler } from '../domain/ports/process-message-handler';

/**
 * Placeholder until F4.2+ wires ffprobe/ffmpeg/S3 pipeline (B5 steps 3–11).
 * Acknowledges the message so the consumer loop and heartbeat can be tested.
 */
@Injectable()
export class NoopProcessMessageHandler implements ProcessMessageHandler {
  private readonly logger = new Logger(NoopProcessMessageHandler.name);

  handle(body: string): Promise<void> {
    this.logger.debug(`Noop handler acknowledged message (${body.length} bytes)`);
    return Promise.resolve();
  }
}
