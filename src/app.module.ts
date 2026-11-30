import { S3Client } from '@aws-sdk/client-s3';
import { SNSClient } from '@aws-sdk/client-sns';
import { DynamicModule, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { ProcessVideoMessageHandler } from './application/process-video-message.handler';
import type { InputObjectStore } from './domain/ports/input-object-store';
import type { OutputObjectReader } from './domain/ports/output-object-reader';
import type { VideoEventsPublisher } from './domain/ports/video-events-publisher';
import type { VideoProcessingPipeline } from './domain/ports/video-processing-pipeline';
import type { WorkerMetrics } from './domain/ports/worker-metrics';
import type { ZipObjectUploader } from './domain/ports/zip-object-uploader';
import type { WorkerEnv } from './infrastructure/config/env';
import {
  APP_ENV_CONFIG,
  INPUT_OBJECT_STORE,
  OUTPUT_OBJECT_READER,
  PROCESS_MESSAGE_HANDLER,
  S3_CLIENT,
  SNS_CLIENT,
  VIDEO_EVENTS_PUBLISHER,
  VIDEO_PROCESSING_PIPELINE,
  WORKER_METRICS,
  ZIP_OBJECT_UPLOADER,
} from './infrastructure/config/tokens';
import { HealthService } from './infrastructure/health/health.service';
import { DefaultVideoProcessingPipeline } from './infrastructure/media/default-video-processing-pipeline';
import { PromWorkerMetrics } from './infrastructure/metrics/prom-worker-metrics';
import { SqsQueueMetricsService } from './infrastructure/metrics/sqs-queue-metrics.service';
import { SnsVideoEventsPublisher } from './infrastructure/messaging/sns-video-events-publisher';
import { VideoProcessConsumerService } from './infrastructure/messaging/video-process-consumer.service';
import { pinoRedactPaths } from './infrastructure/observability/redact';
import { S3InputObjectStore } from './infrastructure/storage/s3-input-object-store';
import { S3OutputObjectReader } from './infrastructure/storage/s3-output-object-reader';
import { S3ZipObjectUploader } from './infrastructure/storage/s3-zip-uploader';
import {
  CORRELATION_HEADER,
  CorrelationMiddleware,
} from './interfaces/http/correlation.middleware';
import { HealthController } from './interfaces/http/health.controller';
import { MetricsController } from './interfaces/http/metrics.controller';

function awsClientConfig(env: WorkerEnv): {
  region: string;
  endpoint?: string;
  forcePathStyle?: boolean;
  credentials?: { accessKeyId: string; secretAccessKey: string };
} {
  return {
    region: env.AWS_REGION,
    endpoint: env.AWS_ENDPOINT,
    forcePathStyle: Boolean(env.AWS_ENDPOINT),
    credentials:
      env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
        ? {
            accessKeyId: env.AWS_ACCESS_KEY_ID,
            secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
          }
        : undefined,
  };
}

@Module({})
export class AppModule implements NestModule {
  static forRoot(env: WorkerEnv): DynamicModule {
    const aws = awsClientConfig(env);
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            redact: {
              paths: pinoRedactPaths,
              censor: '[Redacted]',
            },
            customProps: (req: IncomingMessage) => ({
              correlationId: req.headers[CORRELATION_HEADER],
              service: env.OTEL_SERVICE_NAME,
              env: env.APP_ENV,
            }),
          },
        }),
      ],
      controllers: [HealthController, MetricsController],
      providers: [
        { provide: APP_ENV_CONFIG, useValue: env },
        { provide: S3_CLIENT, useValue: new S3Client(aws) },
        { provide: SNS_CLIENT, useValue: new SNSClient(aws) },
        { provide: WORKER_METRICS, useClass: PromWorkerMetrics },
        SqsQueueMetricsService,
        {
          provide: OUTPUT_OBJECT_READER,
          useFactory: (client: S3Client) => new S3OutputObjectReader({ client }),
          inject: [S3_CLIENT],
        },
        {
          provide: INPUT_OBJECT_STORE,
          useFactory: (client: S3Client) => new S3InputObjectStore({ client }),
          inject: [S3_CLIENT],
        },
        {
          provide: ZIP_OBJECT_UPLOADER,
          useFactory: (client: S3Client) => new S3ZipObjectUploader({ client }),
          inject: [S3_CLIENT],
        },
        {
          provide: VIDEO_EVENTS_PUBLISHER,
          useFactory: (client: SNSClient) =>
            new SnsVideoEventsPublisher({
              client,
              topicArn: env.VIDEO_EVENTS_TOPIC_ARN,
            }),
          inject: [SNS_CLIENT],
        },
        {
          provide: VIDEO_PROCESSING_PIPELINE,
          useFactory: (inputStore: InputObjectStore, zipUploader: ZipObjectUploader) =>
            new DefaultVideoProcessingPipeline({
              bucket: env.S3_BUCKET,
              workRoot: env.WORK_ROOT,
              maxFrames: env.MAX_FRAMES,
              processTimeoutMs: env.PROCESS_TIMEOUT_MS,
              inputStore,
              zipUploader,
            }),
          inject: [INPUT_OBJECT_STORE, ZIP_OBJECT_UPLOADER],
        },
        {
          provide: PROCESS_MESSAGE_HANDLER,
          useFactory: (
            reader: OutputObjectReader,
            publisher: VideoEventsPublisher,
            pipeline: VideoProcessingPipeline,
            metrics: WorkerMetrics,
          ) =>
            new ProcessVideoMessageHandler({
              reader,
              publisher,
              pipeline,
              metrics,
              bucket: env.S3_BUCKET,
            }),
          inject: [
            OUTPUT_OBJECT_READER,
            VIDEO_EVENTS_PUBLISHER,
            VIDEO_PROCESSING_PIPELINE,
            WORKER_METRICS,
          ],
        },
        HealthService,
        VideoProcessConsumerService,
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
