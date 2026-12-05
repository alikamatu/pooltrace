import type { DataReadinessResponse } from '@pooltrace/contracts';
import { AlertTriangle, Info } from 'lucide-react';
import { formatCount, formatUtcTimestamp } from '../../lib/formatters';

/**
 * What the analytics on this page can rest on: how old the tracked pools are,
 * how fresh their snapshots are, and how much event and candle history exists.
 */
export function CoverageSummary({ data, dexNames }: { data: DataReadinessResponse; dexNames: Map<string, string> }) {
  const all = data.ageProfiles.find((p) => p.dexId === null);
  const fresh = data.snapshotFreshness.find((s) => s.dexId === null);
  const name = (id: string) => dexNames.get(id) ?? id;

  return (
    <div>
      <dl className="grid gap-3 text-[12px] sm:grid-cols-2 xl:grid-cols-4">
        <Block term="Pool ages">
          {all ? (
            <>
              <p className="font-mono tabular-nums text-ink">{formatCount(all.totalPools)} tracked</p>
              <ul className="mt-1 space-y-0.5">
                {all.buckets
                  .filter((b) => b.pools > 0 || b.key !== 'unknown')
                  .map((b) => (
                    <li key={b.key} className="flex justify-between gap-2 text-ink-secondary">
                      <span>{b.label}</span>
                      <span className="font-mono tabular-nums">{formatCount(b.pools)}</span>
                    </li>
                  ))}
              </ul>
            </>
          ) : (
            <p className="text-muted">—</p>
          )}
        </Block>
        <Block term="Snapshot freshness">
          {fresh ? (
            <>
              <p className="font-mono tabular-nums text-ink">{formatCount(fresh.fresh)} fresh of {formatCount(fresh.totalPools)}</p>
              <ul className="mt-1 space-y-0.5 text-ink-secondary">
                <Li label="Stale" value={fresh.stale} />
                <Li label="Expired" value={fresh.expired} />
                <Li label="Missing" value={fresh.missing} />
                <Li label="Incomplete" value={fresh.incompleteLatestSnapshot} />
              </ul>
              <p className="mt-1 text-muted">
                Stale after {Math.round(data.snapshotPolicy.staleAfterMinutes / 60)}h, expired after{' '}
                {Math.round(data.snapshotPolicy.expiredAfterMinutes / 60)}h.
              </p>
            </>
          ) : (
            <p className="text-muted">—</p>
          )}
        </Block>
        <Block term="LP-event coverage">
          <ul className="space-y-1">
            {data.coverage.map((c) => (
              <li key={c.dexId} className="text-ink-secondary">
                <span className="text-ink">{name(c.dexId)}</span>
                {c.supportsLiquidityEvents ? (
                  <span className="block font-mono tabular-nums">
                    {formatCount(c.events.syncedPools)}/{formatCount(c.totalPools)} synced · {formatCount(c.events.eventCount)} events
                  </span>
                ) : (
                  <span className="block">Not covered</span>
                )}
              </li>
            ))}
          </ul>
        </Block>
        <Block term="OHLCV coverage">
          <ul className="space-y-1">
            {data.coverage.map((c) => (
              <li key={c.dexId} className="text-ink-secondary">
                <span className="text-ink">{name(c.dexId)}</span>
                <span className="block font-mono tabular-nums">
                  {formatCount(c.ohlcv.poolsWithCandles)}/{formatCount(c.totalPools)} pools · {formatCount(c.ohlcv.dailyCandles)} daily candles
                </span>
              </li>
            ))}
          </ul>
        </Block>
      </dl>

      {data.warnings.length > 0 ? (
        <ul className="mt-4 space-y-1.5 border-t border-border pt-3">
          {data.warnings.map((w, i) => (
            <li key={`${w.code}-${i}`} className="flex items-start gap-2 text-[12px] leading-5 text-ink-secondary">
              {w.severity === 'info' ? (
                <Info className="mt-0.5 size-3.5 shrink-0 text-muted" aria-label="Note" />
              ) : (
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-ink-secondary" aria-label={w.severity === 'critical' ? 'Critical' : 'Warning'} />
              )}
              <span>{w.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-[11px] text-muted">As of {formatUtcTimestamp(data.asOf)}.</p>
    </div>
  );
}

function Li({ label, value }: { label: string; value: number }) {
  return (
    <li className="flex justify-between gap-2">
      <span>{label}</span>
      <span className="font-mono tabular-nums">{formatCount(value)}</span>
    </li>
  );
}

function Block({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-md border border-border px-3 py-2.5">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{term}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}
