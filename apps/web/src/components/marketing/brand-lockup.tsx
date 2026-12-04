import Link from 'next/link';

export function BrandLockup({
  href = '/',
  label = 'PoolTrace',
  onClick,
  size = 'sm',
  className = '',
}: {
  href?: string;
  label?: string;
  onClick?: () => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const imageClass = size === 'md' ? 'h-[34px] w-[136px]' : 'h-8 w-auto';

  return (
    <Link
      href={href}
      aria-label={label}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center rounded-md ${className}`}
    >
      <img
        src="/logo/lockup-horizontal.svg"
        alt=""
        width={293}
        height={74}
        className={`${imageClass} dark:hidden`}
      />
      <img
        src="/pooltrace-brand-kit/logo/lockup-horizontal-dark.svg"
        alt=""
        width={293}
        height={74}
        className={`hidden ${imageClass} dark:block`}
      />
    </Link>
  );
}
