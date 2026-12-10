'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#use-cases', label: 'Use cases' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
  { href: '#contact', label: 'Contact' },
];

/**
 * Landing navigation. It floats over the dark hero (light text, transparent) and turns into a white
 * bar with dark text once the page scrolls or the mobile menu opens.
 */
export function LandingNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const solid = scrolled || open;

  return (
    <header
      className={cn(
        'sticky top-0 z-40 transition-[background-color,border-color,box-shadow] duration-200',
        solid
          ? 'border-b border-[#E6EEE9] bg-white/95 shadow-[0_1px_12px_rgba(15,31,22,0.04)] backdrop-blur'
          : 'border-b border-transparent bg-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo variant={solid ? 'auto' : 'light'} />
        <nav
          className={cn(
            'hidden items-center gap-7 text-sm font-medium lg:flex',
            solid ? 'text-[#5E6E64]' : 'text-white/70',
          )}
        >
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className={cn('transition-colors', solid ? 'hover:text-[#0B1A12]' : 'hover:text-white')}
            >
              {l.label}
            </a>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Button
            variant="ghost"
            className={cn(!solid && 'text-white hover:bg-white/10 hover:text-white')}
            asChild
          >
            <Link href="/login">Sign in</Link>
          </Button>
          <Button
            className={cn(
              'rounded-full px-5',
              !solid && 'bg-[#22C55E] font-semibold text-[#052E14] hover:bg-[#4ADE80]',
            )}
            asChild
          >
            <Link href="/signup">
              Start free trial <ArrowRight />
            </Link>
          </Button>
        </div>
        <button
          className={cn(
            'flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg lg:hidden',
            solid ? 'text-[#0B1A12]' : 'text-white',
          )}
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>
      {open && (
        <div className="border-t border-[#E6EEE9] bg-white px-4 pb-5 lg:hidden">
          <nav className="flex flex-col py-2">
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="py-2.5 text-sm font-medium text-[#0B1A12]"
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/signup">Start free</Link>
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
