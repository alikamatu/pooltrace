import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coinGeckoGet, getCoinGeckoCliConfig } from './lib/coingecko-cli.js';

type OhlcvTuple = [number, number, number, number, number, number];

interface OhlcvEnvelope {
  data: {
    id?: string;
    type?: string;
    attributes?: {
      ohlcv_list?: OhlcvTuple[];
    };
  };
  meta?: Record<string, unknown>;
}

interface MegafilterEnvelope {
  data: Array<{
    id: string;
    attributes: Record<string, unknown>;
  }>;
}

interface TargetPool {
  dexId: string;
  name: string;
  address: string;
  poolCreatedAt: string | null;
  source: string;
}

function validateCandles(candles: OhlcvTuple[]) {
  const seenTimestamps = new Set<number>();
  let duplicateTimestamps = 0;
  let invalidTuple = 0;
  let ohlcInvariantViolations = 0;
  let negativeVolume = 0;
  let activeTradingDays = 0;
  let totalVolumeUsd = 0;
  let descendingTransitions = 0;
  let ascendingTransitions = 0;

  let minTsSec: number | null = null;
  let maxTsSec: number | null = null;
  let prevTs: number | null = null;

  for (const tuple of candles) {
    if (
      !Array.isArray(tuple) ||
      tuple.length !== 6 ||
      tuple.some((v) => typeof v !== 'number' || !Number.isFinite(v))
    ) {
      invalidTuple += 1;
      continue;
    }

    const [ts, open, high, low, close, volume] = tuple;
    if (seenTimestamps.has(ts)) duplicateTimestamps += 1;
    seenTimestamps.add(ts);

    if (prevTs !== null) {
      if (ts < prevTs) descendingTransitions += 1;
      else if (ts > prevTs) ascendingTransitions += 1;
    }
    prevTs = ts;

    if (minTsSec === null || ts < minTsSec) minTsSec = ts;
    if (maxTsSec === null || ts > maxTsSec) maxTsSec = ts;

    const eps = 1e-12;
    if (
      high + eps < low ||
      open > high + eps ||
      open + eps < low ||
      close > high + eps ||
      close + eps < low
    ) {
      ohlcInvariantViolations += 1;
    }

    if (volume < 0) {
      negativeVolume += 1;
    } else {
      totalVolumeUsd += volume;
      if (volume > 0) activeTradingDays += 1;
    }
  }

  const timestampUnit =
    minTsSec !== null && minTsSec > 1e12 ? 'milliseconds' : 'seconds';
  const toIso = (ts: number | null) => {
    if (ts === null) return null;
    const ms = timestampUnit === 'milliseconds' ? ts : ts * 1000;
    return new Date(ms).toISOString();
  };

  let order: 'descending' | 'ascending' | 'single_or_empty' | 'mixed' =
    'single_or_empty';
  if (descendingTransitions > 0 && ascendingTransitions === 0) {
    order = 'descending';
  } else if (ascendingTransitions > 0 && descendingTransitions === 0) {
    order = 'ascending';
  } else if (descendingTransitions > 0 && ascendingTransitions > 0) {
    order = 'mixed';
  }

  const spanDays =
    minTsSec !== null && maxTsSec !== null
      ? Number(
          (
            ((timestampUnit === 'milliseconds'
              ? maxTsSec - minTsSec
              : (maxTsSec - minTsSec) * 1000) /
              (1000 * 60 * 60 * 24))
          ).toFixed(2),
        )
      : 0;

  return {
    candleCount: candles.length,
    uniqueTimestamps: seenTimestamps.size,
    duplicateTimestamps,
    invalidTuple,
    ohlcInvariantViolations,
    negativeVolume,
    timestampUnit,
    order,
    earliestUtc: toIso(minTsSec),
    latestUtc: toIso(maxTsSec),
    spanDays,
    activeTradingDays,
    totalVolumeUsd: Number(totalVolumeUsd.toFixed(2)),
  };
}

async function selectTargets(
  config: ReturnType<typeof getCoinGeckoCliConfig>,
): Promise<TargetPool[]> {
  const cliAddress = process.argv[2]?.trim();
  if (cliAddress) {
    return [
      {
        dexId: 'cli',
        name: cliAddress,
        address: cliAddress,
        poolCreatedAt: null,
        source: 'CLI argument',
      },
    ];
  }

  const targets: TargetPool[] = [];

  // Pick 1 established pool per DEX (highest reserve in Megafilter) to verify multi-day/multi-month OHLCV history
  for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
    const mf = await coinGeckoGet<MegafilterEnvelope>(
      config,
      '/onchain/pools/megafilter',
      {
        page: 1,
        networks: config.networkId,
        dexes: dexId,
        sort: 'reserve_in_usd_desc',
      },
    );
    const oldestOrTop =
      mf.data.find((p) => {
        const created = p.attributes.pool_created_at;
        if (typeof created !== 'string') return false;
        const ageDays = (Date.now() - Date.parse(created)) / (1000 * 60 * 60 * 24);
        return ageDays >= 30;
      }) ?? mf.data[0];

    if (oldestOrTop) {
      const address = String(oldestOrTop.attributes.address ?? '');
      if (address) {
        targets.push({
          dexId,
          name: String(oldestOrTop.attributes.name ?? address),
          address,
          poolCreatedAt:
            typeof oldestOrTop.attributes.pool_created_at === 'string'
              ? oldestOrTop.attributes.pool_created_at
              : null,
          source: 'Megafilter established pool (reserve_in_usd_desc)',
        });
      }
    }
  }

  // Also include 1 newly created pool per DEX from pool-details-sample.json
  try {
    const detailsPath = resolve(
      process.cwd(),
      'tests/fixtures/pool-details-sample.json',
    );
    const details = JSON.parse(readFileSync(detailsPath, 'utf8')) as {
      results?: Array<{
        target: { dexId: string; name: string; address: string };
        response: { data: { attributes: { pool_created_at?: string | null } } };
      }>;
    };
    for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
      const match = details.results?.find((r) => r.target.dexId === dexId);
      if (
        match &&
        !targets.some((t) => t.address === match.target.address)
      ) {
        targets.push({
          dexId,
          name: match.target.name,
          address: match.target.address,
          poolCreatedAt:
            match.response.data.attributes.pool_created_at ?? null,
          source: 'pool-details-sample.json (newly created)',
        });
      }
    }
  } catch {
    // Ignore if fixture missing
  }

  return targets;
}

async function main(): Promise<void> {
  const config = getCoinGeckoCliConfig();
  const targets = await selectTargets(config);

  const dailyReports = [];
  for (const target of targets) {
    const endpoint = `/onchain/networks/${encodeURIComponent(config.networkId)}/pools/${encodeURIComponent(target.address)}/ohlcv/day`;
    const envelope = await coinGeckoGet<OhlcvEnvelope>(config, endpoint, {
      aggregate: 1,
      limit: 1000,
      currency: 'usd',
    });

    const candles = envelope.data.attributes?.ohlcv_list ?? [];
    const stats = validateCandles(candles);

    dailyReports.push({
      target,
      endpoint,
      timeframe: 'day',
      envelopeType: envelope.data.type ?? null,
      meta: envelope.meta ?? null,
      stats,
      sampleFirst3: candles.slice(0, 3),
      sampleLast3: candles.slice(-3),
    });

    console.log(
      `\n• [${target.dexId}] ${target.name} (${target.source}) -> ${target.address}`,
    );
    console.log(
      `    poolCreatedAt=${target.poolCreatedAt ?? 'unknown'} | type=${envelope.data.type ?? 'null'} | candles=${stats.candleCount} | unit=${stats.timestampUnit} | order=${stats.order}`,
    );
    console.log(
      `    range=${stats.earliestUtc ?? 'none'} .. ${stats.latestUtc ?? 'none'} (span=${stats.spanDays}d) | activeDays=${stats.activeTradingDays} | totalVolUsd=${stats.totalVolumeUsd}`,
    );
    console.log(
      `    integrity -> invalid=${stats.invalidTuple}, dups=${stats.duplicateTimestamps}, ohlcViolations=${stats.ohlcInvariantViolations}, negVol=${stats.negativeVolume}`,
    );
    console.log(`    meta keys: ${Object.keys(envelope.meta ?? {}).join(', ')}`);
  }

  // Also test hourly timeframe on the first established pool
  let hourlyCheck = null;
  const established = targets[0];
  if (established) {
    const endpoint = `/onchain/networks/${encodeURIComponent(config.networkId)}/pools/${encodeURIComponent(established.address)}/ohlcv/hour`;
    const envelope = await coinGeckoGet<OhlcvEnvelope>(config, endpoint, {
      aggregate: 1,
      limit: 168,
      currency: 'usd',
    });
    const candles = envelope.data.attributes?.ohlcv_list ?? [];
    const stats = validateCandles(candles);
    hourlyCheck = {
      target: established,
      endpoint,
      timeframe: 'hour',
      stats,
      sampleFirst3: candles.slice(0, 3),
    };
    console.log(
      `\nHourly OHLCV check (limit=168) on [${established.dexId}] ${established.name}:`,
    );
    console.log(
      `    candles=${stats.candleCount} | range=${stats.earliestUtc ?? 'none'} .. ${stats.latestUtc ?? 'none'} | order=${stats.order} | ohlcViolations=${stats.ohlcInvariantViolations}`,
    );
  }

  const outDir = resolve(process.cwd(), 'tests/fixtures');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'ohlcv-sample.json');
  writeFileSync(
    outPath,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        dailyReports,
        hourlyCheck,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log(`\nSaved fixture: tests/fixtures/ohlcv-sample.json`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
