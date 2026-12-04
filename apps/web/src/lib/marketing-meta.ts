import type { Metadata } from 'next';

const OG_IMAGE = {
  url: '/og-image.png',
  width: 1200,
  height: 630,
  alt: 'PoolTrace — Which Solana pools survive after launch?',
} as const;

export function marketingMeta(title: string, description: string, path: string): Metadata {
  const fullTitle = `${title} · PoolTrace`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: fullTitle,
      description,
      url: path,
      siteName: 'PoolTrace',
      type: 'website',
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: ['/og-image.png'],
    },
  };
}
