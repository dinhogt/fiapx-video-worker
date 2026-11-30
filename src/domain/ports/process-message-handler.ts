export type ProcessMessageInput = {
  body: string;
  /** SQS ApproximateReceiveCount (1 on first delivery). */
  receiveCount: number;
};

/**
 * Handles one `video.process` SQS message (B5).
 * Throw for transient failures (message is not deleted → retry via VT).
 */
export interface ProcessMessageHandler {
  handle(input: ProcessMessageInput): Promise<void>;
}
