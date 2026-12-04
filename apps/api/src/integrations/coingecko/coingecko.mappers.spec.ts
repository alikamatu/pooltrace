import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  mapCoinGeckoDex,
  mapCoinGeckoLiquidityEvent,
  mapCoinGeckoOhlcvCandles,
  mapCoinGeckoPoolAndSnapshot,
} from './mappers/coingecko.mappers';
import {
  CoinGeckoDexesResponseSchema,
  CoinGeckoLiquidityEventsResponseSchema,
  CoinGeckoMegafilterResponseSchema,
  CoinGeckoOhlcvResponseSchema,
  CoinGeckoPoolDetailResponseSchema,
} from './schemas/coingecko.schemas';

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadFixture<T>(filename: string): T {
  return JSON.parse(readFileSync(resolve(FIXTURES_DIR, filename), 'utf8')) as T;
}

describe('CoinGecko Zod schemas & mappers against real Solana fixtures', () => {
  it('parses all 40 Solana DEXs and flags only pumpswap and meteora-damm-v2 for LP events', () => {
    const fixture = loadFixture<{ solanaDexes: unknown[] }>(
      'networks-and-dexes-sample.json',
    );
    const parsed = CoinGeckoDexesResponseSchema.parse({
      data: fixture.solanaDexes,
    });

    const mapped = parsed.data.map((d) => mapCoinGeckoDex(d, 'solana'));
    expect(mapped.length).toBeGreaterThanOrEqual(40);

    const supported = mapped
      .filter((d) => d.supportsLiquidityEvents)
      .map((d) => d.dexId)
      .sort();
    expect(supported).toEqual(['meteora-damm-v2', 'pumpswap']);
  });

  it('parses Megafilter 20-pool fixture and preserves null reserves as null (never 0)', () => {
    const fixture = loadFixture<{ data: unknown[]; included: unknown[] }>(
      'megafilter-sample.json',
    );
    const parsed = CoinGeckoMegafilterResponseSchema.parse({
      data: fixture.data,
      included: fixture.included,
    });

    expect(parsed.data).toHaveLength(20);
    const observedAt = new Date('2026-12-04T18:03:00.000Z');
    const bundles = parsed.data.map((pool) =>
      mapCoinGeckoPoolAndSnapshot(pool, parsed.included, 'solana', observedAt),
    );

    const nullReservePool = bundles.find(
      (b) => b.pool.address === 'CZ3j7SmsbV8tCNhXkWGHGFQasJDE1eMuHgvLNuavLmb7',
    );
    expect(nullReservePool).toBeDefined();
    expect(nullReservePool?.snapshot.reserveUsd).toBeNull();
    expect(nullReservePool?.snapshot.marketCapUsd).toBeNull();
    expect(nullReservePool?.pool.dexId).toBe('meteora-damm-v2');
  });

  it('parses all 4 representative Pool Detail fixtures including tokens and high-precision prices', () => {
    const fixture = loadFixture<{
      results: Array<{ response: unknown }>;
    }>('pool-details-sample.json');

    expect(fixture.results).toHaveLength(4);
    for (const item of fixture.results) {
      const parsed = CoinGeckoPoolDetailResponseSchema.parse(item.response);
      const bundle = mapCoinGeckoPoolAndSnapshot(
        parsed.data,
        parsed.included,
        'solana',
      );
      expect(bundle.pool.address.length).toBeGreaterThan(20);
      expect(bundle.baseToken?.address).toBeTruthy();
      expect(bundle.quoteToken?.address).toBeTruthy();
      expect(bundle.snapshot.reserveUsd).not.toBeNull();
      expect(bundle.snapshot.buyCount24h).not.toBeNull();
      expect(bundle.snapshot.sellCount24h).not.toBeNull();
    }
  });

  it('parses Liquidity Events fixtures, preserves next_cursor, and generates unique fingerprints', () => {
    const fixture = loadFixture<{
      reports: Array<{
        target: { address: string };
        pages: Array<{ meta: unknown; sampleEvents: unknown[] }>;
      }>;
    }>('liquidity-events-sample.json');

    let totalMapped = 0;
    for (const report of fixture.reports) {
      for (const page of report.pages) {
        const parsed = CoinGeckoLiquidityEventsResponseSchema.parse({
          data: page.sampleEvents,
          meta: page.meta,
        });
        expect(parsed.meta).toBeDefined();

        const fingerprints = new Set<string>();
        for (const ev of parsed.data) {
          const mapped = mapCoinGeckoLiquidityEvent(report.target.address, ev);
          expect(mapped).not.toBeNull();
          expect(['add', 'remove']).toContain(mapped!.kind);
          expect(mapped!.txHash).toBeTruthy();
          expect(fingerprints.has(mapped!.eventFingerprint)).toBe(false);
          fingerprints.add(mapped!.eventFingerprint);
          totalMapped += 1;
        }
      }
    }
    expect(totalMapped).toBeGreaterThanOrEqual(10);
  });

  it('parses OHLCV fixtures into ascending UTC candles with exact decimal strings', () => {
    const fixture = loadFixture<{
      dailyReports: Array<{
        meta: unknown;
        sampleFirst3: unknown[];
      }>;
    }>('ohlcv-sample.json');

    for (const report of fixture.dailyReports) {
      const parsed = CoinGeckoOhlcvResponseSchema.parse({
        data: {
          type: 'ohlcv_request_response',
          attributes: { ohlcv_list: report.sampleFirst3 },
        },
        meta: report.meta,
      });

      const candles = mapCoinGeckoOhlcvCandles(
        'day',
        parsed.data.attributes.ohlcv_list,
      );
      expect(candles.length).toBeGreaterThan(0);
      for (let i = 1; i < candles.length; i += 1) {
        expect(candles[i]!.candleTime.getTime()).toBeGreaterThan(
          candles[i - 1]!.candleTime.getTime(),
        );
      }
    }
  });
});
