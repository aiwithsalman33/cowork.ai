'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Bot,
  Coins,
  Crown,
  IndianRupee,
  MessageCircle,
  ReceiptText,
  Undo2,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader, Skeleton } from '@/components/ui/misc';
import { get } from '@/lib/api';
import { usePublicPlans } from '@/lib/plans';
import { formatInr, formatNumber } from '@/lib/utils';

// recharts loads as its own chunk when the page mounts, not in the first load (F3)
const loadCharts = () => import('@/components/admin/charts');
const MessagesChart = dynamic(() => loadCharts().then((m) => m.MessagesChart), {
  ssr: false,
  loading: () => <Skeleton className="h-[264px] rounded-xl" />,
});
const SignupsChart = dynamic(() => loadCharts().then((m) => m.SignupsChart), {
  ssr: false,
  loading: () => <Skeleton className="h-[200px] rounded-xl" />,
});
const TokensChart = dynamic(() => loadCharts().then((m) => m.TokensChart), {
  ssr: false,
  loading: () => <Skeleton className="h-[200px] rounded-xl" />,
});

type Overview = {
  kpis: {
    users: number;
    pendingApprovals: number;
    newThisWeek: number;
    mrr: number;
    activeAgents: number;
    messages7d: number;
    errorRate: number;
    failedReplies15m: number;
    tokens30d: number;
    paymentsReview30d: number;
    paymentsRefunded30d: number;
  };
  plans: { plan: string; count: number }[];
  series: { day: string; inbound: number; outbound: number; tokens: number; signups: number }[];
  mailConfigured: boolean;
};

function Kpi({
  label,
  value,
  icon: Icon,
  hint,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  hint?: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
        {label}
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

export default function AdminOverview() {
  useEffect(() => void loadCharts(), []);
  const plans = usePublicPlans();
  const { data, isLoading } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => get<Overview>('/admin/overview'),
    refetchInterval: 60_000,
  });
  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }
  const k = data.kpis;
  const totalPlans = data.plans.reduce((s, p) => s + p.count, 0) || 1;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform overview"
        description="Last 30 days across all tenants."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/plans">
              <Crown /> Edit plans
            </Link>
          </Button>
        }
      />
      {k.pendingApprovals > 0 && (
        <Link
          href="/admin/users?status=PENDING"
          className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft/60 px-4 py-3 text-sm transition-colors hover:bg-primary-soft"
        >
          <span>
            <b>{k.pendingApprovals}</b> new {k.pendingApprovals === 1 ? 'account is' : 'accounts are'} waiting
            for approval.
          </span>
          <span className="font-medium text-primary">Review →</span>
        </Link>
      )}
      {k.paymentsReview30d > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-soft px-4 py-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            <b>{k.paymentsReview30d}</b> {k.paymentsReview30d === 1 ? 'payment needs' : 'payments need'}{' '}
            review (amount, currency or user did not match). The admin email has the details; apply them in
            Admin → Users → user → Payments.
          </span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Users" value={formatNumber(k.users)} icon={Users} hint={`+${k.newThisWeek} this week`} />
        <Kpi label="MRR" value={formatInr(k.mrr)} icon={IndianRupee} hint="active paid plans" />
        <Kpi
          label="Active agents"
          value={formatNumber(k.activeAgents)}
          icon={Bot}
          hint="connected + plan active"
        />
        <Kpi label="Customer messages (7d)" value={formatNumber(k.messages7d)} icon={MessageCircle} />
        <Kpi
          label="Error rate (7d)"
          value={`${k.errorRate}%`}
          icon={AlertTriangle}
          hint="failed replies / messages"
        />
        <Kpi
          label="Failed replies (15 min)"
          value={formatNumber(k.failedReplies15m)}
          icon={AlertTriangle}
          hint={k.failedReplies15m > 20 ? 'Above the alert line — check Logs' : 'alert above 20'}
        />
        <Kpi label="Tokens (30d)" value={formatNumber(k.tokens30d)} icon={Coins} />
        <Kpi label="New signups (7d)" value={formatNumber(k.newThisWeek)} icon={UserPlus} />
        <Kpi
          label="Payments to review (30d)"
          value={formatNumber(k.paymentsReview30d)}
          icon={ReceiptText}
          hint="confirmed but did not match"
        />
        <Kpi
          label="Refunds (30d)"
          value={formatNumber(k.paymentsRefunded30d)}
          icon={Undo2}
          hint="issued in Dodo"
        />
        <Kpi
          label="Email delivery"
          value={data.mailConfigured ? 'On' : 'Off'}
          icon={Activity}
          hint="Verification email (SMTP)"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Messages per day</CardTitle>
        </CardHeader>
        <CardContent>
          <MessagesChart data={data.series} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Signups per day</CardTitle>
          </CardHeader>
          <CardContent>
            <SignupsChart data={data.series} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Token usage per day</CardTitle>
          </CardHeader>
          <CardContent>
            <TokensChart data={data.series} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Users by plan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.plans.map((p) => (
              <div key={p.plan}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{plans.find((x) => x.id === p.plan)?.name ?? p.plan}</span>
                  <span className="font-medium tabular-nums">{p.count}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--chart-1)]"
                    style={{ width: `${(p.count / totalPlans) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
