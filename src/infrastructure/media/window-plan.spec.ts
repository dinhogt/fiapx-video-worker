import { planExtractionWindows } from './window-plan';

describe('planExtractionWindows (D27)', () => {
  it('covers a short video in a single window', () => {
    expect(planExtractionWindows(5, 1)).toEqual([
      { startSeconds: 0, durationSeconds: 5, startNumber: 1 },
    ]);
  });

  it('splits longer videos into 60 s windows with continuing start numbers', () => {
    expect(planExtractionWindows(125, 1)).toEqual([
      { startSeconds: 0, durationSeconds: 60, startNumber: 1 },
      { startSeconds: 60, durationSeconds: 60, startNumber: 61 },
      { startSeconds: 120, durationSeconds: 5, startNumber: 121 },
    ]);
  });

  it('accounts for fps when advancing startNumber', () => {
    expect(planExtractionWindows(90, 2)).toEqual([
      { startSeconds: 0, durationSeconds: 60, startNumber: 1 },
      { startSeconds: 60, durationSeconds: 30, startNumber: 121 },
    ]);
  });

  it('returns empty for non-positive inputs', () => {
    expect(planExtractionWindows(0, 1)).toEqual([]);
    expect(planExtractionWindows(10, 0)).toEqual([]);
  });
});
