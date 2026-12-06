import { Container } from '../../../components/marketing/container';
import { Reveal } from '../../../components/marketing/motion';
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
        title="A Sample Book, Not A Market Reading."
        lede="Filter, sort, and inspect six fictional rows. Each row's status comes from the real activity gate rules applied to sample inputs — nothing on this page is a CoinGecko observation."
      />
      <section className="py-8 sm:py-14">
        <Container>
          <Reveal>
            <p className="mb-8 max-w-3xl rounded-2xl bg-surface px-5 py-4 text-[14px] leading-6 text-ink-secondary">
              {SAMPLE_NOTE} Open the live app for pools the ingestion worker has persisted.
            </p>
            <PreviewStudio />
          </Reveal>
        </Container>
      </section>
      <ClosingBand
        title="Ready For Live Observations?"
        body="Overview, Pool Explorer, and Analytics read directly from the PoolTrace API with real freshness clocks and coverage warnings."
        primary={{ href: '/app/pools', label: 'Open Pool Explorer' }}
        secondary={{ href: '/app', label: 'Open Overview' }}
      />
    </>
  );
}
