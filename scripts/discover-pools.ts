import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coinGeckoGet, getCoinGeckoCliConfig } from './lib/coingecko-cli.js';

interface ResourceItem {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, unknown>;
}

interface MegafilterEnvelope {
  data: ResourceItem[];
  included?: ResourceItem[];
  meta?: Record<string, unknown>;
  links?: Record<string, unknown>;
}

function resolveDexId(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim();
  if (!trimmed || trimmed === 'resolve_from_api') {
    return fallback;
  }
  return trimmed;
}

function getNestedValue(
  obj: Record<string, unknown>,
  path: string[],
): unknown {
  let current: unknown = obj;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

async function main(): Promise<void> {
  const config = getCoinGeckoCliConfig();
  const pumpswapDexId = resolveDexId(
    process.env.COINGECKO_PUMPSWAP_DEX_ID,
    'pumpswap',
  );
  const meteoraDexId = resolveDexId(
    process.env.COINGECKO_METEORA_DAMM_V2_DEX_ID,
    'meteora-damm-v2',
  );
  const dexesParam = `${pumpswapDexId},${meteoraDexId}`;
  const targetCount = 20;

  const collectedPools: ResourceItem[] = [];
  const includedMap = new Map<string, ResourceItem>();
  const pagesFetched: number[] = [];

  for (let page = 1; page <= 5; page += 1) {
    const queryParams = {
      page,
      networks: config.networkId,
      dexes: dexesParam,
      include: 'base_token,quote_token,dex,network',
      sort: 'pool_created_at_desc',
      pool_created_hour_max: 2160,
    };

    const envelope = await coinGeckoGet<MegafilterEnvelope>(
      config,
      '/onchain/pools/megafilter',
      queryParams,
    );

    pagesFetched.push(page);
    if (envelope.data.length === 0) {
      break;
    }

    collectedPools.push(...envelope.data);
    for (const inc of envelope.included ?? []) {
      includedMap.set(`${inc.type}:${inc.id}`, inc);
    }

    const seenDexIds = new Set(
      collectedPools.map((pool) =>
        String(getNestedValue(pool.relationships ?? {}, ['dex', 'data', 'id']) ?? 'unknown'),
      ),
    );

    if (
      collectedPools.length >= targetCount &&
      seenDexIds.has(pumpswapDexId) &&
      seenDexIds.has(meteoraDexId)
    ) {
      break;
    }
  }

  // If combined query returned only one DEX in the newest pages, also fetch 1 page for any missing DEX
  const seenDexIds = new Set(
    collectedPools.map((pool) =>
      String(getNestedValue(pool.relationships ?? {}, ['dex', 'data', 'id']) ?? 'unknown'),
    ),
  );
  for (const requiredDex of [pumpswapDexId, meteoraDexId]) {
    if (!seenDexIds.has(requiredDex)) {
      const extra = await coinGeckoGet<MegafilterEnvelope>(
        config,
        '/onchain/pools/megafilter',
        {
          page: 1,
          networks: config.networkId,
          dexes: requiredDex,
          include: 'base_token,quote_token,dex,network',
          sort: 'pool_created_at_desc',
          pool_created_hour_max: 2160,
        },
      );
      const existingIds = new Set(collectedPools.map((p) => p.id));
      for (const pool of extra.data) {
        if (!existingIds.has(pool.id)) {
          collectedPools.push(pool);
          existingIds.add(pool.id);
        }
      }
      for (const inc of extra.included ?? []) {
        includedMap.set(`${inc.type}:${inc.id}`, inc);
      }
    }
  }

  const outDir = resolve(process.cwd(), 'tests/fixtures');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'megafilter-sample.json');

  const payloadToSave = {
    fetchedAt: new Date().toISOString(),
    endpoint: '/onchain/pools/megafilter',
    query: {
      networks: config.networkId,
      dexes: dexesParam,
      include: 'base_token,quote_token,dex,network',
      sort: 'pool_created_at_desc',
      pool_created_hour_max: 2160,
      pagesFetched,
    },
    totalPools: collectedPools.length,
    data: collectedPools,
    included: Array.from(includedMap.values()),
  };

  writeFileSync(outPath, `${JSON.stringify(payloadToSave, null, 2)}\n`, 'utf8');

  // Summarize by DEX and inspect field coverage
  const dexCounts = new Map<string, number>();
  const attributeKeys = new Set<string>();
  const relationshipKeys = new Set<string>();
  let missingCreatedAt = 0;
  let missingReserve = 0;
  let missingVolume24h = 0;
  let missingTxns24h = 0;

  for (const pool of collectedPools) {
    const dexId = String(
      getNestedValue(pool.relationships ?? {}, ['dex', 'data', 'id']) ?? 'unknown',
    );
    dexCounts.set(dexId, (dexCounts.get(dexId) ?? 0) + 1);

    for (const k of Object.keys(pool.attributes)) {
      attributeKeys.add(k);
    }
    for (const k of Object.keys(pool.relationships ?? {})) {
      relationshipKeys.add(k);
    }

    if (!pool.attributes.pool_created_at) missingCreatedAt += 1;
    if (pool.attributes.reserve_in_usd == null) missingReserve += 1;
    if (getNestedValue(pool.attributes, ['volume_usd', 'h24']) == null) {
      missingVolume24h += 1;
    }
    if (
      getNestedValue(pool.attributes, ['transactions', 'h24', 'buys']) == null ||
      getNestedValue(pool.attributes, ['transactions', 'h24', 'sells']) == null
    ) {
      missingTxns24h += 1;
    }
  }

  console.log(`GET /onchain/pools/megafilter -> ${collectedPools.length} real Solana pools retrieved`);
  console.log(`Saved fixture: tests/fixtures/megafilter-sample.json`);
  console.log('\nBreakdown by DEX:');
  for (const [dexId, count] of dexCounts.entries()) {
    console.log(`  - ${dexId}: ${count} pools`);
  }

  console.log('\nField coverage across sample:');
  console.log(`  - Attribute keys (${attributeKeys.size}): ${Array.from(attributeKeys).sort().join(', ')}`);
  console.log(`  - Relationship keys: ${Array.from(relationshipKeys).sort().join(', ')}`);
  console.log(`  - Included resources: ${includedMap.size}`);
  console.log(
    `  - Missing counts -> pool_created_at: ${missingCreatedAt}, reserve_in_usd: ${missingReserve}, volume_usd.h24: ${missingVolume24h}, transactions.h24: ${missingTxns24h}`,
  );

  console.log('\nSample pool records (first 25):');
  for (const [idx, pool] of collectedPools.slice(0, 25).entries()) {
    const dexId = String(
      getNestedValue(pool.relationships ?? {}, ['dex', 'data', 'id']) ?? 'unknown',
    );
    const name = String(pool.attributes.name ?? 'unnamed');
    const address = String(pool.attributes.address ?? pool.id);
    const createdAt = String(pool.attributes.pool_created_at ?? 'null');
    const reserve = String(pool.attributes.reserve_in_usd ?? 'null');
    const vol24h = String(
      getNestedValue(pool.attributes, ['volume_usd', 'h24']) ?? 'null',
    );
    const buys = getNestedValue(pool.attributes, ['transactions', 'h24', 'buys']);
    const sells = getNestedValue(pool.attributes, ['transactions', 'h24', 'sells']);
    console.log(
      `  ${String(idx + 1).padStart(2, ' ')}. [${dexId}] ${name} | addr=${address} | created=${createdAt} | reserve=$${reserve} | vol24h=$${vol24h} | tx24h=${String(buys)}b/${String(sells)}s`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
