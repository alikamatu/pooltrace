import { Container } from '../../../components/marketing/container';
import { ClosingBand, PageIntro } from '../../../components/marketing/page-intro';
import { PreviewStudio } from '../../../components/marketing/preview-studio';
import { SAMPLE_NOTE } from '../../../components/marketing/sample-book';
import { marketingMeta } from '../../../lib/marketing-meta';

export const metadata = marketingMeta(
  'Preview',
  'An interactive sample book of the PoolTrace layout. Filters, sorting, and activity gates run on fictional rows. Live observations open in the app.',
  '/preview',
);

export default function PreviewPage() {
  return (
    <>
      <PageIntro
        eyebrow="Preview"
        title="A sample book, not a market reading."
        lede="Filter, sort, and inspect six fictional rows. The status of each row is the real classification rule applied to made-up inputs. Nothing on this page is a CoinGecko observation."
      />
      <Container className="py-12 sm:py-16">
        <p className="mb-6 max-w-3xl rounded-lg border border-border bg-surface px-4 py-3 text-[13px] leading-6 text-ink-secondary">
          {SAMPLE_NOTE} Open the app for pools the ingestion worker has actually stored.
        </p>
        <PreviewStudio />
      </Container>
      <ClosingBand
        title="Ready for live observations?"
        body="The explorer, overview, and analytics read the PoolTrace API. If ingestion has not run, those screens say so instead of inventing a figure."
        primary={{ href: '/app/pools', label: 'Open pool explorer' }}
        secondary={{ href: '/app', label: 'Open overview' }}
      />
    </>
  );
}
