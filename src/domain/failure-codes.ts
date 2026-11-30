/** Permanent / transient failure codes published on `video.failed` (B3 / B5). */
export const FAILURE_CODES = {
  INPUT_NOT_FOUND: 'INPUT_NOT_FOUND',
  INVALID_VIDEO: 'INVALID_VIDEO',
  VIDEO_TOO_LONG: 'VIDEO_TOO_LONG',
  NO_FRAMES: 'NO_FRAMES',
  TIMEOUT: 'TIMEOUT',
  PROCESSING_ERROR: 'PROCESSING_ERROR',
} as const;

export type FailureCode = (typeof FAILURE_CODES)[keyof typeof FAILURE_CODES];

/** Safe pt-BR messages for end users — never include ffmpeg/ffprobe output (T-10). */
export const FAILURE_MESSAGES: Record<FailureCode, string> = {
  INPUT_NOT_FOUND: 'O arquivo de entrada não foi encontrado.',
  INVALID_VIDEO: 'O arquivo de vídeo é inválido ou está corrompido.',
  VIDEO_TOO_LONG: 'O vídeo excede o limite máximo de frames permitido.',
  NO_FRAMES: 'Nenhum frame pôde ser extraído do vídeo.',
  TIMEOUT: 'O processamento do vídeo excedeu o tempo limite.',
  PROCESSING_ERROR: 'Ocorreu um erro ao processar o vídeo.',
};

export function failureMessageFor(code: FailureCode): string {
  return FAILURE_MESSAGES[code];
}
