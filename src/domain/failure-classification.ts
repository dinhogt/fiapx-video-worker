import { FAILURE_CODES, type FailureCode } from './failure-codes';

/** SQS max receives before DLQ; last attempt publishes `video.failed` (B3). */
export const MAX_RECEIVE_ATTEMPTS = 3;

const PERMANENT: ReadonlySet<FailureCode> = new Set([
  FAILURE_CODES.INPUT_NOT_FOUND,
  FAILURE_CODES.INVALID_VIDEO,
  FAILURE_CODES.VIDEO_TOO_LONG,
  FAILURE_CODES.NO_FRAMES,
]);

export function isPermanentFailure(code: FailureCode): boolean {
  return PERMANENT.has(code);
}

export function isTransientFailure(code: FailureCode): boolean {
  return !isPermanentFailure(code);
}

export type FailureAction = 'fail_and_ack' | 'retry';

/**
 * B3: permanent → fail immediately; transient retries until receiveCount ≥ 3.
 */
export function decideFailureAction(
  code: FailureCode,
  receiveCount: number,
): FailureAction {
  if (isPermanentFailure(code)) {
    return 'fail_and_ack';
  }
  if (receiveCount >= MAX_RECEIVE_ATTEMPTS) {
    return 'fail_and_ack';
  }
  return 'retry';
}
