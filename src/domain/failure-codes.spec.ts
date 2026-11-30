import { FAILURE_CODES, FAILURE_MESSAGES, failureMessageFor } from './failure-codes';

describe('failure-codes', () => {
  it('exposes B5 failure codes', () => {
    expect(Object.values(FAILURE_CODES)).toEqual(
      expect.arrayContaining([
        'INPUT_NOT_FOUND',
        'INVALID_VIDEO',
        'VIDEO_TOO_LONG',
        'NO_FRAMES',
        'TIMEOUT',
        'PROCESSING_ERROR',
      ]),
    );
  });

  it('returns safe pt-BR messages without tool output', () => {
    for (const code of Object.values(FAILURE_CODES)) {
      const message = failureMessageFor(code);
      expect(message.length).toBeGreaterThan(0);
      expect(message).toBe(FAILURE_MESSAGES[code]);
      expect(message).not.toMatch(/ffmpeg|ffprobe|stack|Error:/i);
    }
  });
});
