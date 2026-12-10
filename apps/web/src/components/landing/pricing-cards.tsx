'use client';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { BRAND, whatsappLink } from '@cowork/shared/brand';
import { limitLines } from '@cowork/shared/plans';
import { Button } from '@/components/ui/button';
import { soldOnline, usePublicBillingEnabled, usePublicPlans } from '@/lib/plans';
import { cn } from '@/lib/utils';

export function PricingCards() {
  const plans = usePublicPlans();
  const billingEnabled = usePublicBillingEnabled();
  return (
    <div className="mx-auto mt-14 grid max-w-5xl items-stretch gap-5 md:grid-cols-3">
      {plans.map((p) => {
        const free = p.id === 'TRIAL';
        return (
          <div
            key={p.id}
            className={cn(
              'relative flex flex-col rounded-3xl border border-[#E6EEE9] bg-white p-8',
              p.popular &&
                'border-[#15803D] shadow-[0_30px_70px_-30px_rgba(21,128,61,0.45)] ring-1 ring-[#15803D] md:-translate-y-2',
            )}
          >
            {(free || p.popular) && (
              <span
                className={cn(
                  'absolute -top-3 left-8 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide',
                  p.popular ? 'bg-[#15803D] text-white' : 'bg-[#ECFDF3] text-[#166534] ring-1 ring-[#BBF7D0]',
                )}
              >
                {p.popular ? 'Most popular' : 'Start free'}
              </span>
            )}
            <h3 className="font-display text-xl font-bold text-[#0B1A12]">{p.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>
            <p className="mt-6 flex items-baseline gap-1.5">
              <span className="font-display text-5xl font-bold tracking-tight text-[#0B1A12]">
                {free ? 'Free' : `₹${p.priceInr.toLocaleString('en-IN')}`}
              </span>
              <span className="text-sm text-muted-foreground">
                {free
                  ? `for ${p.durationDays} days`
                  : p.durationDays === 30
                    ? '/month'
                    : `/${p.durationDays} days`}
              </span>
            </p>
            <ul className="mt-7 flex-1 space-y-3 border-t border-[#E6EEE9] pt-7 text-sm text-[#26372D]">
              {[...limitLines(p), ...p.features].map((f) => (
                <li key={f} className="flex gap-2">
                  <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-primary" /> {f}
                </li>
              ))}
            </ul>
            <Button
              className="mt-8 w-full rounded-full"
              size="lg"
              variant={p.popular ? 'default' : 'outline'}
              asChild
            >
              {free ? (
                <Link href="/signup">Start free trial</Link>
              ) : soldOnline(billingEnabled, p) ? (
                // signed-out visitors are sent to /login and come back here with the checkout open
                <Link href={`/billing?buy=${p.id}`}>Get {p.name}</Link>
              ) : (
                <a
                  href={whatsappLink(`Hi! I'm interested in the ${BRAND.name} ${p.name} plan.`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Get {p.name}
                </a>
              )}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
