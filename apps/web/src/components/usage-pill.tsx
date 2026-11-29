'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';
import { formatNumber } from '@/lib/utils';

type Usage = { used: number; limit: number | null };

/** "Starter · 1,240 / 3,000 replies" in the top bar; links to Billing. */
export function UsagePill({ planName }: { planName: string }) {
  const { data } = useQuery({
    queryKey: ['billing'],
    queryFn: () => get<{ usage: { messages: Usage } }>('/billing'),
    staleTime: 60_000,
  });
  const u = data?.usage.messages;
  return (
    <Link
      href="/billing"
      className="hidden items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary sm:inline-flex"
    >
      {planName}
      {u && (
        <span className="tabular font-medium text-primary/80">
          · {formatNumber(u.used)}
          {u.limit != null && ` / ${formatNumber(u.limit)}`} replies
        </span>
      )}
    </Link>
  );
}
