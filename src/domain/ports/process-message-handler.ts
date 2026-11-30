/**
 * Handles one `video.process` SQS body (B5).
 * Throw for transient failures (message is not deleted → retry via VT).
 */
export interface ProcessMessageHandler {
  handle(body: string): Promise<void>;
}
