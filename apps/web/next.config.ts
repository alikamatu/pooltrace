import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@pooltrace/contracts'],
  reactStrictMode: true,
};

export default nextConfig;
