import { Logger } from '@nestjs/common';
import { safeParseMessage } from '@dinhogt/fiapx-contracts';
import type { ProcessMessageHandler } from '../domain/ports/process-message-handler';
import type { OutputObjectReader } from '../domain/ports/output-object-reader';
import type { VideoEventsPublisher } from '../domain/ports/video-events-publisher';
import { republishProcessedIfExists } from './republish-processed-if-exists';

export type ProcessVideoMessageHandlerDeps = {
  reader: OutputObjectReader;
  publisher: VideoEventsPublisher;
  bucket: string;
};

/**
 * B5 steps 2–3 (F4.5). Full ffmpeg pipeline remains deferred (F4.6+).
 * Missing output currently acknowledges like the previous noop.
 */
export class ProcessVideoMessageHandler implements ProcessMessageHandler {
  private readonly logger = new Logger(ProcessVideoMessageHandler.name);

  constructor(private readonly deps: ProcessVideoMessageHandlerDeps) {}

  async handle(body: string): Promise<void> {
    let raw: unknown;
    try {
      raw = JSON.parse(body) as unknown;
    } catch {
      this.logger.warn('Invalid process message JSON; discarding');
      return;
    }

    const parsed = safeParseMessage(raw);
    if (!parsed.success || parsed.data.type !== 'video.process') {
      this.logger.warn('Invalid video.process envelope; discarding');
      return;
    }

    const result = await republishProcessedIfExists(
      {
        reader: this.deps.reader,
        publisher: this.deps.publisher,
        bucket: this.deps.bucket,
      },
      parsed.data,
    );

    if (result.status === 'republished') {
      this.logger.log(
        `Idempotent hit for ${parsed.data.payload.videoId}: republished video.processed (${result.frameCount} frames)`,
      );
      return;
    }

    this.logger.debug(
      `Output missing for ${parsed.data.payload.videoId}; pipeline not yet wired (noop ack)`,
    );
  }
}
