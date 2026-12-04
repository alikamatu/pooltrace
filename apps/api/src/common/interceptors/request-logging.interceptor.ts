import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { logStructured } from '../logging/structured-logger';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(RequestLoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();
    const path = request.path ?? request.url.split('?')[0] ?? request.url;

    return next.handle().pipe(
      tap({
        next: () => {
          logStructured(this.logger, 'log', 'http.request', {
            method: request.method,
            path,
            statusCode: response.statusCode,
            durationMs: Date.now() - startedAt,
            outcome: 'ok',
          });
        },
        error: (error: unknown) => {
          const statusCode =
            error instanceof HttpException ? error.getStatus() : 500;
          logStructured(
            this.logger,
            statusCode >= 500 ? 'error' : 'warn',
            'http.request',
            {
              method: request.method,
              path,
              statusCode,
              durationMs: Date.now() - startedAt,
              outcome: 'error',
              error: error instanceof Error ? error.message : 'Unknown error',
            },
          );
        },
      }),
    );
  }
}
