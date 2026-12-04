import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coinGeckoGet, getCoinGeckoCliConfig } from './lib/coingecko-cli.js';

interface ResourceItem {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, unknown>;
}

interface PoolDetailEnvelope {
  data: ResourceItem;
  included?: ResourceItem[];
  meta?: Record<string, unknown>;
}

interface MegafilterFixture {
  data: ResourceItem[];
}

interface TargetPool {
  dexId: string;
  name: string;
  address: string;
  note: string;
}

function getNested(obj: Record<string, unknown>, path: string[]): unknown {
  let curr: unknown = obj;
  for (const key of path) {
    if (typeof curr !== 'object' || curr === null) return undefined;
    curr = (curr as Record<string, unknown>)[key];
  }
  return curr;
}

function selectRepresentativePools(): TargetPool[] {
  const cliAddresses = process.argv.slice(2).filter((arg) => arg.trim().length > 0);
  if (cliAddresses.length > 0) {
    return cliAddresses.map((address) => ({
      dexId: 'cli',
      name: address,
      address,
      note: 'CLI-specified pool',
    }));
  }

  const fixturePath = resolve(process.cwd(), 'tests/fixtures/megafilter-sample.json');
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as MegafilterFixture;

  const byDex = (dexId: string) =>
    fixture.data.filter(
      (p) => String(getNested(p.relationships ?? {}, ['dex', 'data', 'id'])) === dexId,
    );

  const pickHighestVolume = (pools: ResourceItem[]) =>
    [...pools].sort(
      (a, b) =>
        Number(getNested(b.attributes, ['volume_usd', 'h24']) ?? 0) -
        Number(getNested(a.attributes, ['volume_usd', 'h24']) ?? 0),
    );

  const pumpswapPools = pickHighestVolume(byDex('pumpswap'));
  const meteoraPools = pickHighestVolume(byDex('meteora-damm-v2'));

  const meteoraNullReserve = byDex('meteora-damm-v2').find(
    (p) => p.attributes.reserve_in_usd == null,
  );

  const selected: TargetPool[] = [];
  const pushPool = (pool: ResourceItem | undefined, dexId: string, note: string) => {
    if (!pool) return;
    const address = String(pool.attributes.address ?? '');
    if (!address || selected.some((s) => s.address === address)) return;
    selected.push({
      dexId,
      name: String(pool.attributes.name ?? address),
      address,
      note,
    });
  };

  pushPool(pumpswapPools[0], 'pumpswap', 'highest 24h volume in sample');
  pushPool(pumpswapPools[1], 'pumpswap', 'second highest 24h volume in sample');
  pushPool(meteoraPools[0], 'meteora-damm-v2', 'highest 24h volume in sample');
  pushPool(
    meteoraNullReserve ?? meteoraPools[1],
    'meteora-damm-v2',
    meteoraNullReserve
      ? 'null reserve_in_usd edge case from Megafilter'
      : 'second highest 24h volume in sample',
  );

  return selected;
}

function summarizeValueType(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    return `object{${keys.slice(0, 6).join(',')}${keys.length > 6 ? ',…' : ''}}`;
  }
  return typeof value;
}

async function main(): Promise<void> {
  const config = getCoinGeckoCliConfig();
  const targets = selectRepresentativePools();

  if (targets.length === 0) {
    throw new Error('No representative pools found to inspect.');
  }

  const results: Array<{
    target: TargetPool;
    endpoint: string;
    response: PoolDetailEnvelope;
  }> = [];

  for (const target of targets) {
    const endpoint = `/onchain/networks/${encodeURIComponent(config.networkId)}/pools/${encodeURIComponent(target.address)}`;
    const response = await coinGeckoGet<PoolDetailEnvelope>(config, endpoint, {
      include: 'base_token,quote_token,dex',
      include_composition: 'true',
    });
    results.push({ target, endpoint, response });
  }

  const outDir = resolve(process.cwd(), 'tests/fixtures');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'pool-details-sample.json');
  writeFileSync(
    outPath,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        query: {
          include: 'base_token,quote_token,dex',
          include_composition: 'true',
        },
        count: results.length,
        results,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  console.log(
    `Inspected ${results.length} representative Solana pools -> saved to tests/fixtures/pool-details-sample.json\n`,
  );

  const allAttrKeys = new Set<string>();
  const attrTypes = new Map<string, Set<string>>();
  const includedKeysByType = new Map<string, Set<string>>();

  for (const item of results) {
    const attrs = item.response.data.attributes;
    for (const [k, v] of Object.entries(attrs)) {
      allAttrKeys.add(k);
      const set = attrTypes.get(k) ?? new Set<string>();
      set.add(summarizeValueType(v));
      attrTypes.set(k, set);
    }

    for (const inc of item.response.included ?? []) {
      const keySet = includedKeysByType.get(inc.type) ?? new Set<string>();
      for (const k of Object.keys(inc.attributes)) {
        keySet.add(k);
      }
      includedKeysByType.set(inc.type, keySet);
    }

    const relKeys = Object.keys(item.response.data.relationships ?? {}).sort();
    const tx24h = getNested(attrs, ['transactions', 'h24']) as
      | Record<string, unknown>
      | undefined;
    console.log(
      `• [${item.target.dexId}] ${item.target.name} (${item.target.note})`,
    );
    console.log(`    address:          ${item.target.address}`);
    console.log(`    pool_created_at:  ${String(attrs.pool_created_at ?? 'null')}`);
    console.log(`    reserve_in_usd:   ${String(attrs.reserve_in_usd ?? 'null')}`);
    console.log(`    fdv_usd:          ${String(attrs.fdv_usd ?? 'null')}`);
    console.log(`    market_cap_usd:   ${String(attrs.market_cap_usd ?? 'null')}`);
    console.log(`    base_price_usd:   ${String(attrs.base_token_price_usd ?? 'null')}`);
    console.log(`    quote_price_usd:  ${String(attrs.quote_token_price_usd ?? 'null')}`);
    console.log(
      `    volume_usd.h24:   ${String(getNested(attrs, ['volume_usd', 'h24']) ?? 'null')}`,
    );
    console.log(
      `    txns.h24:         buys=${String(tx24h?.buys ?? 'null')} sells=${String(tx24h?.sells ?? 'null')} buyers=${String(tx24h?.buyers ?? 'null')} sellers=${String(tx24h?.sellers ?? 'null')}`,
    );
    console.log(`    relationships:    ${relKeys.join(', ')}`);
    console.log(
      `    included count:   ${(item.response.included ?? []).length}`,
    );
  }

  console.log('\nAll observed data.attributes keys and types:');
  for (const key of Array.from(allAttrKeys).sort()) {
    const types = Array.from(attrTypes.get(key) ?? []).sort().join(' | ');
    console.log(`  - ${key}: ${types}`);
  }

  console.log('\nIncluded resource attribute keys by type:');
  for (const [type, keys] of includedKeysByType.entries()) {
    console.log(`  - ${type}: ${Array.from(keys).sort().join(', ')}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
