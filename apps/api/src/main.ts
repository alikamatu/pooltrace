import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { parseCorsOrigins, type AppEnvConfig } from './common/config/env.config';
import { ApiHttpExceptionFilter } from './common/filters/http-exception.filter';
import { ReadCacheInterceptor } from './common/interceptors/read-cache.interceptor';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  const configService = app.get<ConfigService<AppEnvConfig, true>>(ConfigService);
  const nodeEnv = configService.get('NODE_ENV', { infer: true });
  const port = configService.get('API_PORT', { infer: true });
  const corsOrigin = configService.get('CORS_ORIGIN', { infer: true });
  const requestTimeoutMs = configService.get('API_REQUEST_TIMEOUT_MS', {
    infer: true,
  });
  const cacheTtlMs = configService.get('ANALYTICS_CACHE_TTL_MS', { infer: true });
  const enableSwagger =
    configService.get('ENABLE_SWAGGER', { infer: true }) ?? nodeEnv !== 'production';

  // Hide Express fingerprint and attach baseline HTTP security headers.
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  expressApp.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (nodeEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: parseCorsOrigins(corsOrigin),
    methods: ['GET', 'HEAD', 'OPTIONS'],
    allowedHeaders: ['Accept', 'Content-Type'],
    maxAge: 600,
  });
  app.useGlobalFilters(new ApiHttpExceptionFilter());
  app.useGlobalInterceptors(
    new RequestLoggingInterceptor(),
    new ReadCacheInterceptor(nodeEnv === 'test' ? 0 : cacheTtlMs),
    new TimeoutInterceptor(requestTimeoutMs),
  );
  app.enableShutdownHooks();

  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('PoolTrace API')
      .setDescription(
        'Internal REST API for Solana liquidity pool intelligence and on-chain market analytics.',
      )
      .setVersion('1.0.0')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(port);
  logger.log(`PoolTrace API listening on http://localhost:${port}/api/v1`);
}

void bootstrap();
