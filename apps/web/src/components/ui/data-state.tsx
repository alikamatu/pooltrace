export function LoadingPanel({ label = 'Loading data...' }: { label?: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-6 text-sm text-zinc-400">
      {label}
    </div>
  );
}

export function ErrorPanel({
  title = 'Unable to load data',
  detail,
}: {
  title?: string;
  detail?: string;
}) {
  return (
    <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-6 text-sm">
      <p className="font-medium text-rose-300">{title}</p>
      {detail ? <p className="mt-1 text-zinc-400">{detail}</p> : null}
    </div>
  );
}

export function EmptyPanel({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-6 text-sm">
      <p className="font-medium text-zinc-200">{title}</p>
      <p className="mt-1 text-zinc-400">{description}</p>
    </div>
  );
}
