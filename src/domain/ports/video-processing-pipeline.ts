import type { VideoProcessMessage } from '@dinhogt/fiapx-contracts';
import type { FailureCode } from '../failure-codes';

export type PipelineSuccess = {
  ok: true;
  frameCount: number;
  zipSizeBytes: number;
  durationMs: number;
  completedAt: string;
};

export type PipelineFailure = {
  ok: false;
  code: FailureCode;
};

export type PipelineResult = PipelineSuccess | PipelineFailure;

/**
 * Runs B5 steps 4–10 (download → probe → extract → upload).
 * Returns typed failure codes; does not publish SNS events.
 */
export interface VideoProcessingPipeline {
  process(message: VideoProcessMessage): Promise<PipelineResult>;
}
