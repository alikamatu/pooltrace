import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coinGeckoGet, getCoinGeckoCliConfig } from './lib/coingecko-cli.js';

interface NamedResource {
  id: string;
  type?: string;
  attributes?: { name?: string };
}

interface ListEnvelope<T> {
  data: T[];
  links?: { next?: string | null };
}

async function fetchAllPages(
  config: ReturnType<typeof getCoinGeckoCliConfig>,
  path: string,
  maxPages = 10,
): Promise<NamedResource[]> {
  const results: NamedResource[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const response = await coinGeckoGet<ListEnvelope<NamedResource>>(
      config,
      path,
      { page },
    );

    if (response.data.length === 0) {
      break;
    }

    results.push(...response.data);

    if (response.links && !response.links.next) {
      break;
    }
  }

  return results;
}

async function main(): Promise<void> {
  const config = getCoinGeckoCliConfig();

  // 1. Call GET /onchain/networks and verify target network
  const networks = await fetchAllPages(config, '/onchain/networks', 10);
  const solanaNetwork = networks.find((n) => n.id === config.networkId);

  console.log(`GET /onchain/networks -> ${networks.length} total networks`);
  if (solanaNetwork) {
    console.log(
      `  Verified network: id="${solanaNetwork.id}" name="${solanaNetwork.attributes?.name ?? solanaNetwork.id}"`,
    );
  } else {
    console.log(
      `  WARNING: network id "${config.networkId}" not found in /onchain/networks.`,
    );
  }

  // 2. Call GET /onchain/networks/{network}/dexes across all pages
  const dexesPath = `/onchain/networks/${encodeURIComponent(config.networkId)}/dexes`;
  const dexes = await fetchAllPages(config, dexesPath, 10);

  console.log(`\nGET ${dexesPath} -> ${dexes.length} total DEXs`);

  const pumpCandidates = dexes.filter((dex) => {
    const label = `${dex.id} ${dex.attributes?.name ?? ''}`.toLowerCase();
    return label.includes('pump');
  });

  const meteoraCandidates = dexes.filter((dex) => {
    const label = `${dex.id} ${dex.attributes?.name ?? ''}`.toLowerCase();
    return label.includes('meteora');
  });

  console.log('\nPump-related DEXs on Solana:');
  for (const dex of pumpCandidates) {
    console.log(`  - id="${dex.id}" name="${dex.attributes?.name ?? dex.id}"`);
  }

  console.log('\nMeteora-related DEXs on Solana:');
  for (const dex of meteoraCandidates) {
    console.log(`  - id="${dex.id}" name="${dex.attributes?.name ?? dex.id}"`);
  }

  const pumpswap = pumpCandidates.find((dex) => {
    const label = `${dex.id} ${dex.attributes?.name ?? ''}`.toLowerCase();
    return label.includes('pumpswap') || label.includes('pump-swap') || label.includes('pump_swap');
  });

  const meteoraDammV2 = meteoraCandidates.find((dex) => {
    const label = `${dex.id} ${dex.attributes?.name ?? ''}`.toLowerCase();
    return (
      label.includes('damm-v2') ||
      label.includes('damm_v2') ||
      label.includes('damm v2') ||
      (label.includes('damm') && label.includes('v2'))
    );
  });

  console.log('\nResolved identifiers:');
  console.log(
    `  COINGECKO_PUMPSWAP_DEX_ID=${pumpswap ? pumpswap.id : 'NOT_FOUND'}`,
  );
  console.log(
    `  COINGECKO_METEORA_DAMM_V2_DEX_ID=${meteoraDammV2 ? meteoraDammV2.id : 'NOT_FOUND'}`,
  );

  const outDir = resolve(process.cwd(), 'tests/fixtures');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'networks-and-dexes-sample.json');
  writeFileSync(
    outPath,
    `${JSON.stringify(
      {
        fetchedAt: new Date().toISOString(),
        networksEndpoint: '/onchain/networks',
        totalNetworks: networks.length,
        verifiedNetwork: solanaNetwork ?? null,
        dexesEndpoint: dexesPath,
        totalSolanaDexes: dexes.length,
        resolvedDexIds: {
          pumpswap: pumpswap?.id ?? null,
          meteoraDammV2: meteoraDammV2?.id ?? null,
        },
        solanaDexes: dexes,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  console.log('\nSaved fixture: tests/fixtures/networks-and-dexes-sample.json');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
