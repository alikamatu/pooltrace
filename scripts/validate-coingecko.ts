import { coinGeckoGet, getCoinGeckoCliConfig } from './lib/coingecko-cli.js';

interface GenericListEnvelope {
  data: Array<{
    id: string;
    attributes?: Record<string, unknown>;
  }>;
}

/**
 * Day-1 CoinGecko API validation harness matching Section 20 of
 * docs/PoolTrace_Project_Overview.md. Never logs API credentials.
 */
async function main(): Promise<void> {
  const config = getCoinGeckoCliConfig();

  const networks = await coinGeckoGet<GenericListEnvelope>(
    config,
    '/onchain/networks',
    { page: 1 },
  );
  const hasSolana = networks.data.some((n) => n.id === config.networkId);
  console.log(
    `[1/4] /onchain/networks -> ${networks.data.length} networks (has ${config.networkId}: ${hasSolana})`,
  );

  const dexes = await coinGeckoGet<GenericListEnvelope>(
    config,
    `/onchain/networks/${encodeURIComponent(config.networkId)}/dexes`,
    { page: 1 },
  );
  const targetDexes = dexes.data
    .filter((d) => {
      const label = `${d.id} ${String(d.attributes?.name ?? '')}`.toLowerCase();
      return (
        label.includes('pumpswap') ||
        (label.includes('meteora') && label.includes('damm'))
      );
    })
    .map((d) => d.id);

  console.log(
    `[2/4] /onchain/networks/${config.networkId}/dexes -> ${dexes.data.length} dexes (targets: ${targetDexes.join(', ') || 'none matched'})`,
  );

  const megafilter = await coinGeckoGet<GenericListEnvelope>(
    config,
    '/onchain/pools/megafilter',
    {
      page: 1,
      networks: config.networkId,
      dexes: targetDexes.length > 0 ? targetDexes.join(',') : undefined,
      include: 'base_token,quote_token,dex,network',
      sort: 'pool_created_at_desc',
      pool_created_hour_max: 2160,
    },
  );
  console.log(
    `[3/4] /onchain/pools/megafilter -> ${megafilter.data.length} pools returned on page 1`,
  );

  const firstPoolAddress = String(
    megafilter.data[0]?.attributes?.address ?? '',
  );
  if (firstPoolAddress) {
    const ohlcv = await coinGeckoGet<{
      data?: { attributes?: { ohlcv_list?: unknown[] } };
    }>(
      config,
      `/onchain/networks/${encodeURIComponent(config.networkId)}/pools/${encodeURIComponent(firstPoolAddress)}/ohlcv/day`,
      { aggregate: 1, limit: 30, currency: 'usd' },
    );
    const candles = ohlcv.data?.attributes?.ohlcv_list?.length ?? 0;
    console.log(
      `[4/4] /ohlcv/day for ${firstPoolAddress} -> ${candles} candles`,
    );
  } else {
    console.log('[4/4] Skipped OHLCV check: no pool address in page 1 sample.');
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
