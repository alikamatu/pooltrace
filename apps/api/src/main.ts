import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import type { AppEnvConfig } from './common/config/env.config';
import { ApiHttpExceptionFilter } from './common/filters/http-exception.filter';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  const configService = app.get<ConfigService<AppEnvConfig, true>>(ConfigService);
  const port = configService.get('API_PORT', { infer: true });
  const corsOrigin = configService.get('CORS_ORIGIN', { infer: true });
  const requestTimeoutMs = configService.get('API_REQUEST_TIMEOUT_MS', {
    infer: true,
  });

  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: corsOrigin.split(',').map((origin) => origin.trim()),
  });
  app.useGlobalFilters(new ApiHttpExceptionFilter());
  app.useGlobalInterceptors(
    new RequestLoggingInterceptor(),
    new TimeoutInterceptor(requestTimeoutMs),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('PoolTrace API')
    .setDescription(
      'Internal REST API for Solana liquidity pool intelligence and on-chain market analytics.',
    )
    .setVersion('1.0.0')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(port);
  logger.log(`PoolTrace API listening on http://localhost:${port}/api/v1`);
}

void bootstrap();
