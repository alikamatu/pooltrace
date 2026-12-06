import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pooltrace/contracts', 'three'],
  reactStrictMode: true,
  async redirects() {
    return [
      { source: '/pools', destination: '/app/pools', permanent: false },
      {
        source: '/pools/:network/:address',
        destination: '/app/pools/:network/:address',
        permanent: false,
      },
      { source: '/lifecycle', destination: '/app/lifecycle', permanent: false },
      { source: '/dex-comparison', destination: '/app/dex-comparison', permanent: false },
      { source: '/liquidity-flows', destination: '/app/liquidity-flows', permanent: false },
      { source: '/research', destination: '/app/research', permanent: false },
      { source: '/analytics', destination: '/app/analytics', permanent: false },
      { source: '/methodology', destination: '/app/methodology', permanent: false },
      { source: '/data-coverage', destination: '/app/data-coverage', permanent: false },
    ];
  },
};

export default nextConfig;
