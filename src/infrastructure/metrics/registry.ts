import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';

/** Shared Prometheus registry for `/metrics` (ADR-011 / F4.7). */
export const metricsRegistry = new Registry();

collectDefaultMetrics({ register: metricsRegistry });

export const videoProcessingDurationSeconds = new Histogram({
  name: 'video_processing_duration_seconds',
  help: 'Duração do processamento de vídeo no worker (segundos)',
  buckets: [1, 5, 15, 30, 60, 120, 300, 600, 900],
  registers: [metricsRegistry],
});

export const framesExtractedTotal = new Counter({
  name: 'frames_extracted_total',
  help: 'Total de frames PNG extraídos com sucesso',
  registers: [metricsRegistry],
});

/** ApproximateNumberOfMessagesVisible na fila video-process. */
export const videoProcessQueueMessages = new Gauge({
  name: 'video_process_queue_messages',
  help: 'Mensagens visíveis na fila video-process',
  registers: [metricsRegistry],
});

export const videoProcessQueueMessagesNotVisible = new Gauge({
  name: 'video_process_queue_messages_not_visible',
  help: 'Mensagens em flight (not visible) na fila video-process',
  registers: [metricsRegistry],
});

/** ApproximateNumberOfMessagesVisible na DLQ — alerta DLQNotEmpty (ADR-011). */
export const dlqMessages = new Gauge({
  name: 'dlq_messages',
  help: 'Mensagens visíveis na DLQ de video-process',
  registers: [metricsRegistry],
});
