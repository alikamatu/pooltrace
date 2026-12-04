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
      { source: '/analytics', destination: '/app/analytics', permanent: false },
      { source: '/methodology', destination: '/app/methodology', permanent: false },
    ];
  },
};

export default nextConfig;
