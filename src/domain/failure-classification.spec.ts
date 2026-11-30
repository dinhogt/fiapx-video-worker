import {
  decideFailureAction,
  isPermanentFailure,
  isTransientFailure,
  MAX_RECEIVE_ATTEMPTS,
} from './failure-classification';
import { FAILURE_CODES, type FailureCode } from './failure-codes';

describe('failure-classification (F4.6 / B3)', () => {
  const permanent: FailureCode[] = [
    FAILURE_CODES.INPUT_NOT_FOUND,
    FAILURE_CODES.INVALID_VIDEO,
    FAILURE_CODES.VIDEO_TOO_LONG,
    FAILURE_CODES.NO_FRAMES,
  ];
  const transient: FailureCode[] = [
    FAILURE_CODES.TIMEOUT,
    FAILURE_CODES.PROCESSING_ERROR,
  ];

  it.each(permanent)('marks %s as permanent', (code) => {
    expect(isPermanentFailure(code)).toBe(true);
    expect(isTransientFailure(code)).toBe(false);
    expect(decideFailureAction(code, 1)).toBe('fail_and_ack');
  });

  it.each(transient)('retries %s when receiveCount < %s', (code) => {
    expect(isTransientFailure(code)).toBe(true);
    expect(decideFailureAction(code, 1)).toBe('retry');
    expect(decideFailureAction(code, 2)).toBe('retry');
  });

  it.each(transient)(
    'fails and acks %s on receiveCount ≥ MAX_RECEIVE_ATTEMPTS',
    (code) => {
      expect(decideFailureAction(code, MAX_RECEIVE_ATTEMPTS)).toBe('fail_and_ack');
      expect(decideFailureAction(code, MAX_RECEIVE_ATTEMPTS + 1)).toBe('fail_and_ack');
    },
  );
});
