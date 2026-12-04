import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorEnvelope } from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { CoinGeckoApiError } from '../../integrations/coingecko/coingecko.client';

const SECRET_PATTERNS = [/CG-[A-Za-z0-9_-]{8,}/g, /x-cg-pro-api-key[^\s,;"]*/gi];

export function sanitizeErrorMessage(raw: string): string {
  let sanitized = raw;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[REDACTED]');
  }
  return sanitized;
}

@Catch()
export class ApiHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let message = 'An unexpected error occurred.';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = sanitizeErrorMessage(body);
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record.error === 'string') {
          error = record.error;
        }
        if (typeof record.message === 'string') {
          message = sanitizeErrorMessage(record.message);
        } else if (Array.isArray(record.message)) {
          message = sanitizeErrorMessage(record.message.join('; '));
        }
      }
      if (error === 'Internal Server Error' && statusCode < 500) {
        error = HttpStatus[statusCode] ?? 'Request Error';
      }
    } else if (exception instanceof CoinGeckoApiError) {
      statusCode = this.mapUpstreamStatus(exception.statusCode);
      error = HttpStatus[statusCode] ?? 'Upstream Error';
      message =
        statusCode === HttpStatus.BAD_REQUEST
          ? sanitizeErrorMessage(exception.message)
          : statusCode === HttpStatus.GATEWAY_TIMEOUT
            ? 'Upstream market data provider timed out.'
            : statusCode === HttpStatus.TOO_MANY_REQUESTS
              ? 'Upstream market data provider rate limit reached. Please retry shortly.'
              : 'Upstream market data provider is temporarily unavailable.';
      this.logger.warn(
        `CoinGecko upstream error on ${request.method} ${request.url}: ${sanitizeErrorMessage(exception.message)}`,
      );
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        error = 'Not Found';
        message = 'Requested resource was not found.';
      } else if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        error = 'Conflict';
        message = 'A conflicting record already exists.';
      } else {
        statusCode = HttpStatus.SERVICE_UNAVAILABLE;
        error = 'Service Unavailable';
        message = 'Database request could not be completed.';
      }
      this.logger.error(
        `Prisma error ${exception.code} on ${request.method} ${request.url}`,
      );
    } else if (exception instanceof Prisma.PrismaClientInitializationError) {
      statusCode = HttpStatus.SERVICE_UNAVAILABLE;
      error = 'Service Unavailable';
      message = 'Database connection is currently unavailable.';
      this.logger.error(
        `Prisma initialization error on ${request.method} ${request.url}`,
      );
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}: ${sanitizeErrorMessage(exception.message)}`,
      );
    }

    const envelope: ApiErrorEnvelope = {
      statusCode,
      error,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(envelope);
  }

  private mapUpstreamStatus(upstreamStatus: number): number {
    if (upstreamStatus === 400) return HttpStatus.BAD_REQUEST;
    if (upstreamStatus === 429) return HttpStatus.TOO_MANY_REQUESTS;
    if (upstreamStatus === 504) return HttpStatus.GATEWAY_TIMEOUT;
    if (upstreamStatus === 503) return HttpStatus.SERVICE_UNAVAILABLE;
    return HttpStatus.BAD_GATEWAY;
  }
}
