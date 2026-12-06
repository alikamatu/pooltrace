import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ReadCacheInterceptor } from './read-cache.interceptor';

function mockContext(url: string, method = 'GET', query: Record<string, string> = {}) {
  const headers: Record<string, string> = {};
  const response = {
    statusCode: 200,
    setHeader: vi.fn((k: string, v: string) => {
      headers[k] = v;
    }),
  };
  const ctx = {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({ method, originalUrl: url, url, query }),
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
  return { ctx, headers };
}

describe('ReadCacheInterceptor', () => {
  it('caches read-heavy analytics responses and serves warm HITs without calling handler twice', async () => {
    const interceptor = new ReadCacheInterceptor(30_000);
    const handlerFn = vi.fn(() => of({ ok: true, count: 42 }));
    const next: CallHandler = { handle: handlerFn };

    const first = mockContext('/api/v1/overview?network=solana');
    const r1 = await lastValueFrom(interceptor.intercept(first.ctx, next));
    expect(r1).toEqual({ ok: true, count: 42 });
    expect(first.headers['X-PoolTrace-Cache']).toBe('MISS');
    expect(first.headers['Cache-Control']).toContain('max-age=30');

    const second = mockContext('/api/v1/overview?network=solana');
    const r2 = await lastValueFrom(interceptor.intercept(second.ctx, next));
    expect(r2).toEqual({ ok: true, count: 42 });
    expect(second.headers['X-PoolTrace-Cache']).toBe('HIT');
    expect(handlerFn).toHaveBeenCalledTimes(1);
  });

  it('bypasses cache for non-cacheable endpoints, refresh=true, or ttlMs=0', async () => {
    const interceptor = new ReadCacheInterceptor(30_000);
    const handlerFn = vi.fn(() => of({ status: 'ok' }));
    const next: CallHandler = { handle: handlerFn };

    const health = mockContext('/api/v1/health/sync');
    await lastValueFrom(interceptor.intercept(health.ctx, next));
    await lastValueFrom(interceptor.intercept(health.ctx, next));
    expect(handlerFn).toHaveBeenCalledTimes(2);
    expect(health.headers['X-PoolTrace-Cache']).toBeUndefined();

    const refresh = mockContext('/api/v1/overview?refresh=true', 'GET', { refresh: 'true' });
    await lastValueFrom(interceptor.intercept(refresh.ctx, next));
    expect(handlerFn).toHaveBeenCalledTimes(3);

    const disabled = new ReadCacheInterceptor(0);
    const ov = mockContext('/api/v1/overview');
    await lastValueFrom(disabled.intercept(ov.ctx, next));
    await lastValueFrom(disabled.intercept(ov.ctx, next));
    expect(handlerFn).toHaveBeenCalledTimes(5);
  });

  it('evicts the oldest entry when maxEntries is reached', async () => {
    const interceptor = new ReadCacheInterceptor(30_000, ['/api/v1/analytics/'], 2);
    const handlerFn = vi.fn(() => of({ ok: true }));
    const next: CallHandler = { handle: handlerFn };

    await lastValueFrom(interceptor.intercept(mockContext('/api/v1/analytics/a').ctx, next));
    await lastValueFrom(interceptor.intercept(mockContext('/api/v1/analytics/b').ctx, next));
    await lastValueFrom(interceptor.intercept(mockContext('/api/v1/analytics/c').ctx, next));
    // /analytics/a was evicted
    const again = mockContext('/api/v1/analytics/a');
    await lastValueFrom(interceptor.intercept(again.ctx, next));
    expect(again.headers['X-PoolTrace-Cache']).toBe('MISS');
    expect(handlerFn).toHaveBeenCalledTimes(4);
  });
});
