import {
  BadRequestException,
  RequestTimeoutException,
  type ArgumentsHost,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { delay, firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CoinGeckoApiError } from '../../integrations/coingecko/coingecko.client';
import { TimeoutInterceptor } from '../interceptors/timeout.interceptor';
import { PoolOhlcvQuerySchema, PoolPathParamsSchema } from '../pipes/request-schemas';
import { ZodValidationPipe } from '../pipes/zod-validation.pipe';
import {
  ApiHttpExceptionFilter,
  sanitizeErrorMessage,
} from './http-exception.filter';

function createMockHost(url = '/api/v1/pools') {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET', url }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('Request validation, timeouts, and error handling', () => {
  it('sanitizes accidental API keys from error strings', () => {
    const clean = sanitizeErrorMessage(
      'Failed with key CG-AbCdEf1234567890 and header x-cg-pro-api-key=secret',
    );
    expect(clean).not.toContain('CG-AbCdEf1234567890');
    expect(clean).not.toContain('secret');
    expect(clean).toContain('[REDACTED]');
  });

  it('maps CoinGeckoApiError timeout to 504 without leaking upstream details', () => {
    const filter = new ApiHttpExceptionFilter();
    const { host, status, json } = createMockHost('/api/v1/overview');

    filter.catch(
      new CoinGeckoApiError('CoinGecko timed out with CG-SuperSecretKey123', 504, true),
      host,
    );

    expect(status).toHaveBeenCalledWith(504);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 504,
        message: 'Upstream market data provider timed out.',
        path: '/api/v1/overview',
      }),
    );
  });

  it('maps Prisma initialization errors to 503 Service Unavailable', () => {
    const filter = new ApiHttpExceptionFilter();
    const { host, status, json } = createMockHost('/api/v1/pools');

    const prismaError = new Prisma.PrismaClientInitializationError(
      'Can not reach database',
      '6.19.3',
    );
    filter.catch(prismaError, host);

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 503,
        error: 'Service Unavailable',
      }),
    );
  });

  it('formats ZodValidationPipe failures as HTTP 400 BadRequestException', () => {
    const pathPipe = new ZodValidationPipe(PoolPathParamsSchema);
    expect(() =>
      pathPipe.transform({ network: 'solana', address: '../etc/passwd' }),
    ).toThrow(BadRequestException);

    const ohlcvPipe = new ZodValidationPipe(PoolOhlcvQuerySchema);
    expect(ohlcvPipe.transform({ timeframe: 'hour', limit: '48' })).toEqual({
      timeframe: 'hour',
      limit: 48,
      refresh: false,
    });
    expect(() => ohlcvPipe.transform({ timeframe: 'year' })).toThrow(
      BadRequestException,
    );
  });

  it('throws RequestTimeoutException when a route exceeds TimeoutInterceptor limit', async () => {
    const interceptor = new TimeoutInterceptor(25);
    const slowHandler: CallHandler = {
      handle: () => of('late').pipe(delay(100)),
    };

    await expect(
      firstValueFrom(
        interceptor.intercept({} as ExecutionContext, slowHandler),
      ),
    ).rejects.toBeInstanceOf(RequestTimeoutException);
  });

  it('allows fast handlers through TimeoutInterceptor normally', async () => {
    const interceptor = new TimeoutInterceptor(200);
    const fastHandler: CallHandler = {
      handle: () => of({ ok: true }),
    };

    await expect(
      firstValueFrom(
        interceptor.intercept({} as ExecutionContext, fastHandler),
      ),
    ).resolves.toEqual({ ok: true });
  });
});
