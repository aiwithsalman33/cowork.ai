import Link from 'next/link';
import { BRAND } from '@cowork/shared/brand';
import { cn } from '@/lib/utils';

/**
 * Work Engine AI logo: a gear (the engine that does the work) with a chat bubble at its centre.
 * Standalone files for other uses live in /public (logo.svg, logo-light.svg, logo-mark.svg/.png).
 *
 * The green tile is a CSS gradient, not an SVG <linearGradient>: several logos render on one page
 * (some inside hidden menus), and SVG gradients defined in hidden elements do not paint in Chrome.
 */
const GEAR =
  'M18.8 11.84L21.14 11.1L21.71 7.35L26.29 7.35L26.86 11.1L29.2 11.84L31.38 12.97L34.43 10.73L37.67 13.97L35.43 17.02L36.56 19.2L37.3 21.54L41.05 22.11L41.05 26.69L37.3 27.26L36.56 29.6L35.43 31.78L37.67 34.83L34.43 38.07L31.38 35.83L29.2 36.96L26.86 37.7L26.29 41.45L21.71 41.45L21.14 37.7L18.8 36.96L16.62 35.83L13.57 38.07L10.33 34.83L12.57 31.78L11.44 29.6L10.7 27.26L6.95 26.69L6.95 22.11L10.7 21.54L11.44 19.2L12.57 17.02L10.33 13.97L13.57 10.73L16.62 12.97Z';
const BUBBLE =
  'M18.6 18.2H29.4A2.6 2.6 0 0 1 32 20.8V26.2A2.6 2.6 0 0 1 29.4 28.8H22.2L19.2 31.4V28.8H18.6A2.6 2.6 0 0 1 16 26.2V20.8A2.6 2.6 0 0 1 18.6 18.2Z';

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex aspect-square h-8 shrink-0 items-center justify-center rounded-[27%] bg-gradient-to-br from-[#22C55E] to-[#0F6B32] shadow-[0_2px_8px_-2px_rgba(21,128,61,0.45)]',
        className,
      )}
    >
      <svg viewBox="0 0 48 48" className="h-full w-full">
        <path fill="#fff" fillRule="evenodd" d={GEAR + BUBBLE} />
        <circle cx="20.6" cy="23.5" r="1.35" fill="#fff" />
        <circle cx="24" cy="23.5" r="1.35" fill="#fff" />
        <circle cx="27.4" cy="23.5" r="1.35" fill="#fff" />
      </svg>
    </span>
  );
}

/** "Work Engine AI" → "Work Engine" + green "AI" (the last word is the accent) */
const NAME_HEAD = BRAND.name.split(' ').slice(0, -1).join(' ');
const NAME_TAIL = BRAND.name.split(' ').at(-1)!;

const SIZES = {
  sm: { mark: 'h-7', text: 'text-[15px]', gap: 'gap-2' },
  md: { mark: 'h-8', text: 'text-[17px]', gap: 'gap-2.5' },
  lg: { mark: 'h-10', text: 'text-xl', gap: 'gap-3' },
} as const;

export function Logo({
  className,
  collapsed,
  variant = 'auto',
  size = 'md',
  href = '/',
}: {
  className?: string;
  /** mark only (collapsed sidebar, small spaces) */
  collapsed?: boolean;
  /** "light" = white name, for dark or coloured backgrounds */
  variant?: 'auto' | 'light';
  size?: keyof typeof SIZES;
  href?: string;
}) {
  const s = SIZES[size];
  return (
    <Link
      href={href}
      aria-label={`${BRAND.name} home`}
      className={cn('flex shrink-0 items-center', s.gap, className)}
    >
      <LogoMark className={collapsed ? 'h-9' : s.mark} />
      {!collapsed && (
        <span
          className={cn(
            'whitespace-nowrap font-display font-bold tracking-tight',
            s.text,
            variant === 'light' ? 'text-white' : 'text-[#0F1F16]',
          )}
        >
          {NAME_HEAD}
          {NAME_HEAD && ' '}
          <span className={variant === 'light' ? 'text-[#4ADE80]' : 'text-primary'}>{NAME_TAIL}</span>
        </span>
      )}
    </Link>
  );
}
