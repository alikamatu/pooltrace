import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coinGeckoGet, getCoinGeckoCliConfig } from './lib/coingecko-cli.js';

interface ResourceItem {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, unknown>;
}

interface EventsEnvelope {
  data: ResourceItem[];
  meta?: Record<string, unknown>;
  links?: Record<string, unknown>;
}

interface MegafilterEnvelope {
  data: ResourceItem[];
}

interface TargetPool {
  dexId: string;
  name: string;
  address: string;
  source: string;
}

function buildFingerprint(poolAddress: string, event: ResourceItem): string {
  const attrs = event.attributes;
  const canonical = [
    poolAddress,
    String(attrs.tx_hash ?? ''),
    String(attrs.kind ?? '').toLowerCase(),
    String(attrs.block_timestamp ?? ''),
    String(attrs.base_token_amount ?? ''),
    String(attrs.quote_token_amount ?? ''),
  ].join('|');
  return createHash('sha256').update(canonical).digest('hex');
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

function extractNextCursor(envelope: EventsEnvelope): string | null {
  const metaCursor = envelope.meta?.next_cursor;
  if (typeof metaCursor === 'string' && metaCursor.length > 0) {
    return metaCursor;
  }
  return null;
}

async function selectTargetPools(
  config: ReturnType<typeof getCoinGeckoCliConfig>,
): Promise<TargetPool[]> {
  const cliAddress = process.argv[2]?.trim();
  if (cliAddress) {
    return [
      {
        dexId: 'cli',
        name: cliAddress,
        address: cliAddress,
        source: 'CLI argument',
      },
    ];
  }

  const targets: TargetPool[] = [];

  // Fetch one high-volume established pool per supported DEX to ensure rich add/remove + pagination history
  for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
    const mf = await coinGeckoGet<MegafilterEnvelope>(
      config,
      '/onchain/pools/megafilter',
      {
        page: 1,
        networks: config.networkId,
        dexes: dexId,
        sort: 'h24_volume_usd_desc',
      },
    );
    const topPool = mf.data[0];
    if (topPool) {
      const address = String(topPool.attributes.address ?? '');
      if (address) {
        targets.push({
          dexId,
          name: String(topPool.attributes.name ?? address),
          address,
          source: 'Megafilter top 24h volume',
        });
      }
    }
  }

  // Also include one recently inspected pool per DEX from pool-details-sample.json
  try {
    const detailsPath = resolve(
      process.cwd(),
      'tests/fixtures/pool-details-sample.json',
    );
    const details = JSON.parse(readFileSync(detailsPath, 'utf8')) as {
      results?: Array<{ target: { dexId: string; name: string; address: string } }>;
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
          source: 'pool-details-sample.json',
        });
      }
    }
  } catch {
    // Ignore if fixture not present
  }

  return targets;
}

async function fetchPaginatedEvents(
  config: ReturnType<typeof getCoinGeckoCliConfig>,
  target: TargetPool,
  perPage: number,
  maxPages: number,
) {
  const endpoint = `/onchain/networks/${encodeURIComponent(config.networkId)}/pools/${encodeURIComponent(target.address)}/liquidity_events`;
  const pages: Array<{
    page: number;
    cursorUsed: string | null;
    returnedCount: number;
    nextCursor: string | null;
    meta: Record<string, unknown> | undefined;
    links: Record<string, unknown> | undefined;
    data: ResourceItem[];
  }> = [];

  let cursor: string | undefined;
  for (let page = 1; page <= maxPages; page += 1) {
    const envelope = await coinGeckoGet<EventsEnvelope>(config, endpoint, {
      per_page: perPage,
      cursor,
    });
    const nextCursor = extractNextCursor(envelope);
    pages.push({
      page,
      cursorUsed: cursor ?? null,
      returnedCount: envelope.data.length,
      nextCursor,
      meta: envelope.meta,
      links: envelope.links,
      data: envelope.data,
    });

    if (!nextCursor || envelope.data.length === 0) {
      break;
    }
    cursor = nextCursor;
  }

  const allEvents = pages.flatMap((p) => p.data);
  const idSet = new Set<string>();
  const fpSet = new Set<string>();
  let duplicateIds = 0;
  let duplicateFingerprints = 0;
  let addCount = 0;
  let removeCount = 0;
  let otherKindCount = 0;
  let missingTxHash = 0;
  let invalidTimestamp = 0;
  let nonMonotonicDesc = 0;

  let prevTs: number | null = null;
  let minTs: number | null = null;
  let maxTs: number | null = null;
  const rawTimestampSamples: unknown[] = [];
  const attrKeys = new Set<string>();

  for (const ev of allEvents) {
    if (idSet.has(ev.id)) duplicateIds += 1;
    idSet.add(ev.id);

    const fp = buildFingerprint(target.address, ev);
    if (fpSet.has(fp)) duplicateFingerprints += 1;
    fpSet.add(fp);

    for (const k of Object.keys(ev.attributes)) {
      attrKeys.add(k);
    }

    const kind = String(ev.attributes.kind ?? '').toLowerCase();
    if (kind === 'add') addCount += 1;
    else if (kind === 'remove') removeCount += 1;
    else otherKindCount += 1;

    if (!ev.attributes.tx_hash) missingTxHash += 1;

    const rawTs = ev.attributes.block_timestamp;
    if (rawTimestampSamples.length < 3) rawTimestampSamples.push(rawTs);
    const ts = parseTimestampMs(rawTs);
    if (ts === null) {
      invalidTimestamp += 1;
    } else {
      if (minTs === null || ts < minTs) minTs = ts;
      if (maxTs === null || ts > maxTs) maxTs = ts;
      if (prevTs !== null && ts > prevTs) {
        nonMonotonicDesc += 1;
      }
      prevTs = ts;
    }
  }

  // Check page-to-page overlap specifically
  const page1Ids = new Set((pages[0]?.data ?? []).map((e) => e.id));
  const page2Overlap = (pages[1]?.data ?? []).filter((e) =>
    page1Ids.has(e.id),
  ).length;

  return {
    target,
    endpoint,
    perPage,
    pagesFetched: pages.length,
    totalEvents: allEvents.length,
    uniqueIds: idSet.size,
    duplicateIds,
    uniqueFingerprints: fpSet.size,
    duplicateFingerprints,
    page2OverlapWithPage1: page2Overlap,
    kinds: { add: addCount, remove: removeCount, other: otherKindCount },
    missingTxHash,
    timestamps: {
      rawSamples: rawTimestampSamples,
      invalidCount: invalidTimestamp,
      earliestUtc: minTs !== null ? new Date(minTs).toISOString() : null,
      latestUtc: maxTs !== null ? new Date(maxTs).toISOString() : null,
      strictlyNonIncreasingDesc: nonMonotonicDesc === 0,
      nonMonotonicTransitions: nonMonotonicDesc,
    },
    attributeKeys: Array.from(attrKeys).sort(),
    pages: pages.map((p) => ({
      page: p.page,
      cursorUsed: p.cursorUsed,
      returnedCount: p.returnedCount,
      nextCursor: p.nextCursor,
      meta: p.meta,
      links: p.links,
      sampleEvents: p.data.slice(0, 5),
    })),
  };
}

async function main(): Promise<void> {
  const config = getCoinGeckoCliConfig();
  const maxPages = Number.parseInt(process.argv[3] ?? '3', 10);
  const targets = await selectTargetPools(config);

  const reports = [];
  for (const target of targets) {
    const report = await fetchPaginatedEvents(
      config,
      target,
      50,
      Number.isFinite(maxPages) ? maxPages : 3,
    );
    reports.push(report);

    console.log(
      `\n• [${target.dexId}] ${target.name} (${target.source}) -> ${target.address}`,
    );
    console.log(
      `    pages=${report.pagesFetched} (per_page=50) | totalEvents=${report.totalEvents} | uniqueIds=${report.uniqueIds} (dups=${report.duplicateIds}) | page2Overlap=${report.page2OverlapWithPage1}`,
    );
    console.log(
      `    kinds: add=${report.kinds.add}, remove=${report.kinds.remove}, other=${report.kinds.other} | missingTxHash=${report.missingTxHash}`,
    );
    console.log(
      `    timestamps: earliest=${report.timestamps.earliestUtc ?? 'none'} | latest=${report.timestamps.latestUtc ?? 'none'} | descOrdered=${report.timestamps.strictlyNonIncreasingDesc} | rawSample=${JSON.stringify(report.timestamps.rawSamples[0] ?? null)}`,
    );
    console.log(
      `    meta page 1: ${JSON.stringify(report.pages[0]?.meta ?? null)}`,
    );
    if (report.attributeKeys.length > 0) {
      console.log(`    attribute keys: ${report.attributeKeys.join(', ')}`);
    }
  }

  // Run a small-page pagination verification (per_page=2, up to 3 pages) for one pool per DEX with >= 3 events
  const paginationChecks = [];
  for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
    const candidate = reports.find(
      (r) => r.target.dexId === dexId && r.totalEvents >= 3,
    )?.target;
    if (!candidate) continue;

    const check = await fetchPaginatedEvents(config, candidate, 2, 3);
    paginationChecks.push(check);
    console.log(
      `\nPagination verification (per_page=2, up to 3 pages) on [${candidate.dexId}] ${candidate.address}:`,
    );
    for (const p of check.pages) {
      console.log(
        `    page ${p.page}: count=${p.returnedCount}, cursorUsed=${p.cursorUsed ? 'yes' : 'none'}, nextCursor=${p.nextCursor ? 'present' : 'null'}`,
      );
    }
    console.log(
      `    totalEvents=${check.totalEvents}, uniqueIds=${check.uniqueIds}, page2OverlapWithPage1=${check.page2OverlapWithPage1}, duplicateIds=${check.duplicateIds}, descOrdered=${check.timestamps.strictlyNonIncreasingDesc}`,
    );
  }

  const outDir = resolve(process.cwd(), 'tests/fixtures');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'liquidity-events-sample.json');
  writeFileSync(
    outPath,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        reports,
        paginationChecks,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log(`\nSaved fixture: tests/fixtures/liquidity-events-sample.json`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
