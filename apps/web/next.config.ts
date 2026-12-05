import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

/**
 * The monorepo keeps one .env at its root, but Next only reads apps/web/.env*.
 * Carry the public API URL across so the web app and the API agree on the
 * port. Only this NEXT_PUBLIC_ value is read; nothing else in the root .env is
 * exposed to the browser bundle.
 */
function rootEnvValue(key: string): string | undefined {
  const path = resolve(__dirname, '../../.env');
  if (!existsSync(path)) return undefined;
  const line = readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}=`));
  const value = line?.slice(key.length + 1).trim().replace(/^["']|["']$/g, '');
  return value || undefined;
}

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  rootEnvValue('NEXT_PUBLIC_API_BASE_URL') ??
  'http://localhost:4000/api/v1';

const nextConfig: NextConfig = {
  transpilePackages: ['@pooltrace/contracts', 'three'],
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_API_BASE_URL: apiBaseUrl,
  },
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
