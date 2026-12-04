const RING =
  'M89.193 30.515A44.75 44.75 0 1 1 65.485 6.807A4.25 4.25 0 0 1 62.164 14.632A36.25 36.25 0 1 0 81.368 33.836A4.25 4.25 0 0 1 89.193 30.515Z';
const BAR_TOP =
  'M34.43 26.50A1.90 1.90 0 0 1 35.94 25.75L65.16 25.75A1.90 1.90 0 0 1 66.68 28.80L61.57 35.50A1.90 1.90 0 0 1 60.06 36.25L30.84 36.25A1.90 1.90 0 0 1 29.32 33.20Z';
const BAR_MID =
  'M29.32 45.80A1.90 1.90 0 0 1 30.84 42.75L60.06 42.75A1.90 1.90 0 0 1 61.57 43.50L66.68 50.20A1.90 1.90 0 0 1 65.16 53.25L35.94 53.25A1.90 1.90 0 0 1 34.43 52.50Z';
const BAR_BOTTOM =
  'M34.43 60.50A1.90 1.90 0 0 1 35.94 59.75L65.16 59.75A1.90 1.90 0 0 1 66.68 62.80L61.57 69.50A1.90 1.90 0 0 1 60.06 70.25L30.84 70.25A1.90 1.90 0 0 1 29.32 67.20Z';

export function Mark({
  className = '',
  title,
}: {
  className?: string;
  title?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="2 2 92 92"
      className={className}
      role={title ? 'img' : 'presentation'}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path fill="currentColor" d={RING} />
      <path fill="currentColor" d={BAR_TOP} />
      <path fill="currentColor" d={BAR_MID} />
      <path fill="currentColor" d={BAR_BOTTOM} />
      <circle cx="76.638" cy="19.362" r="6.2" className="fill-accent" />
    </svg>
  );
}
