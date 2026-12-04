import { Mark } from './mark';

export function HeroFallback() {
  return (
    <div className="relative h-full w-full text-ink">
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 100 100"
        aria-hidden="true"
      >
        <g fill="none" stroke="currentColor" strokeWidth="0.35" opacity="0.2">
          <circle cx="50" cy="50" r="46" />
          <circle cx="50" cy="50" r="36" />
          <circle cx="50" cy="50" r="26" />
        </g>
      </svg>
      <div className="absolute inset-[18%]">
        <Mark className="h-full w-full" />
      </div>
    </div>
  );
}
