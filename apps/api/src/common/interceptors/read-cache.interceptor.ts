import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';

interface CacheEntry {
  body: unknown;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 120;

/**
 * Bounded in-memory TTL cache for read-only GET endpoints (overview, analytics,
 * methodology). Avoids Redis overhead while keeping warm analytics sub-millisecond.
 * Disabled automatically when ttlMs <= 0 or when a client passes ?refresh=true.
 */
@Injectable()
export class ReadCacheInterceptor implements NestInterceptor {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly ttlMs: number,
    private readonly cacheablePrefixes: ReadonlyArray<string> = [
      '/api/v1/overview',
      '/api/v1/analytics/',
      '/api/v1/methodology',
      '/api/v1/dexes',
    ],
    private readonly maxEntries = DEFAULT_MAX_ENTRIES,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.ttlMs <= 0 || context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    if (request.method !== 'GET') {
      return next.handle();
    }

    const url = request.originalUrl || request.url;
    const path = url.split('?')[0] ?? '';
    const isCacheable = this.cacheablePrefixes.some(
      (prefix) => path === prefix || path.startsWith(prefix),
    );
    if (!isCacheable || request.query?.refresh === 'true') {
      return next.handle();
    }

    const now = Date.now();
    const hit = this.cache.get(url);
    if (hit && hit.expiresAt > now) {
      response.setHeader('X-PoolTrace-Cache', 'HIT');
      this.setCacheControl(response);
      return of(hit.body);
    }
    if (hit) {
      this.cache.delete(url);
    }

    response.setHeader('X-PoolTrace-Cache', 'MISS');
    this.setCacheControl(response);

    return next.handle().pipe(
      tap((body) => {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          this.store(url, body, Date.now() + this.ttlMs);
        }
      }),
    );
  }

  private setCacheControl(response: Response): void {
    const maxAgeSec = Math.max(1, Math.floor(this.ttlMs / 1000));
    response.setHeader(
      'Cache-Control',
      `public, max-age=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 2}`,
    );
  }

  private store(key: string, body: unknown, expiresAt: number): void {
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { body, expiresAt });
  }
}
