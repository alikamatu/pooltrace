'use client';

import { ErrorPanel, LoadingPanel } from '../../components/ui/data-state';
import { useMethodologyQuery } from '../../hooks/use-pooltrace-queries';
import { formatUtcTimestamp } from '../../lib/formatters';

export default function MethodologyPage() {
  const { data, isLoading, isError, error } = useMethodologyQuery();

  if (isLoading) {
    return <LoadingPanel label="Loading methodology..." />;
  }

  if (isError || !data) {
    return (
      <ErrorPanel
        title="Unable to load methodology from API"
        detail={error instanceof Error ? error.message : undefined}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Methodology & Coverage
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Metric definitions, configurable thresholds, data attribution, and
          known coverage caveats.
        </p>
      </div>

      <section className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 text-sm">
        <h2 className="font-semibold text-white">Data Attribution</h2>
        <p className="mt-1 text-zinc-300">{data.attribution.statement}</p>
        <p className="mt-1 text-xs text-zinc-400">
          Last successful sync: {formatUtcTimestamp(data.lastSuccessfulSyncAt)}
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-white">Metric Definitions</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {data.definitions.map((def) => (
            <div
              key={def.id}
              className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4"
            >
              <h3 className="text-sm font-semibold text-white">{def.title}</h3>
              <pre className="mt-2 overflow-x-auto rounded bg-zinc-950 p-2 font-mono text-xs text-emerald-300">
                {def.formula}
              </pre>
              <p className="mt-2 text-xs text-zinc-400">{def.notes}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
        <h2 className="text-sm font-semibold text-white">
          Known Coverage Caveats
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-zinc-300">
          {data.coverageCaveats.map((caveat) => (
            <li key={caveat}>{caveat}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
