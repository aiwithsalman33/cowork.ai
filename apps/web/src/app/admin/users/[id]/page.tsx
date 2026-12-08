'use client';
import { Fragment, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, Info } from 'lucide-react';
import type { ChannelStatus, ChannelType, PaymentDTO } from '@cowork/shared/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader, Skeleton } from '@/components/ui/misc';
import { ChannelIcon, ChannelStatusBadge, CHANNEL_LABEL } from '@/components/channel-badge';
import { get, post } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { PaymentStatusPill, paymentAmount, providerLabel } from '@/components/payments';
import { cn, formatDateTime, formatNumber } from '@/lib/utils';
import { UserActionsMenu } from '@/components/admin/user-actions';

type Log = { id: string; level: 'INFO' | 'WARN' | 'ERROR'; type: string; message: string; createdAt: string };
type Detail = {
  user: {
    id: string;
    email: string;
    name: string;
    role: 'USER' | 'ADMIN';
    status: 'ACTIVE' | 'SUSPENDED';
    plan: string;
    planActive: boolean;
    trialEndsAt: string | null;
    subscriptionStatus: string | null;
    currentPeriodEnd: string | null;
    createdAt: string;
    lastLoginAt: string | null;
    emailVerified: boolean;
  };
  agent: {
    name: string;
    businessName: string;
    provider: string | null;
    model: string | null;
    isActive: boolean;
  } | null;
  channels: {
    id: string;
    type: ChannelType;
    name: string;
    status: ChannelStatus;
    externalId: string | null;
    lastError: string | null;
  }[];
  apiKeys: { provider: string; model: string; last4: string }[];
  google: { email: string | null; status: string; services: string[] } | null;
  sheets: { name: string; purpose: string }[];
  attribution: {
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    utmTerm: string | null;
    utmContent: string | null;
    referrer: string | null;
    coupon: { id: string; code: string; affiliateName: string; percentOff: number } | null;
  };
  usage: { monthMessages: number; totalMessages: number; contacts: number; skills: number; tokens: number };
  payments: PaymentDTO[];
  errors: Log[];
  logs: Log[];
};

const ICON = { INFO: Info, WARN: AlertTriangle, ERROR: AlertCircle };

/** Where the user came from: UTM tags and coupon of the link they signed up with. */
function SourceCard({ a }: { a: Detail['attribution'] }) {
  const rows: [string, React.ReactNode][] = [
    ['UTM source', a.utmSource],
    ['UTM medium', a.utmMedium],
    ['UTM campaign', a.utmCampaign],
    ['UTM term', a.utmTerm],
    ['UTM content', a.utmContent],
    ['Referrer', a.referrer],
    [
      'Signup coupon',
      a.coupon && (
        <Link href="/admin/coupons" className="hover:underline">
          <span className="font-mono">{a.coupon.code}</span> · {a.coupon.affiliateName} ({a.coupon.percentOff}
          % off)
        </Link>
      ),
    ],
  ];
  const empty = rows.every(([, v]) => !v);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Source</CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {empty ? (
          <p className="text-muted-foreground">
            Direct signup: no UTM tags, referrer or coupon were recorded.
          </p>
        ) : (
          <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-y-2">
            {rows.map(([label, value]) => (
              <Fragment key={label}>
                <span className="text-muted-foreground">{label}</span>
                <span className="break-words">{value || '—'}</span>
              </Fragment>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentsCard({ userId, payments }: { userId: string; payments: PaymentDTO[] }) {
  const apply = useAction(
    (orderId: string) => post(`/admin/payments/${encodeURIComponent(orderId)}/apply-review`),
    {
      success: 'Payment applied — plan updated',
      invalidate: [['admin-user', userId]],
    },
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payments</CardTitle>
      </CardHeader>
      <CardContent className="divide-y text-sm">
        {!payments.length && <p className="text-muted-foreground">No payments.</p>}
        {payments.map((p) => (
          <div key={p.orderId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <div className="font-medium">
                {p.plan} · {paymentAmount(p)} · {p.durationDays} days
                {p.couponCode && (
                  <span className="font-normal text-primary">
                    {' '}
                    · {p.discountPercent}% off with {p.couponCode}
                  </span>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {providerLabel(p.provider)} · order {p.orderId}
                {p.providerPaymentId ? ` · ${p.providerPaymentId}` : ''} · {formatDateTime(p.createdAt)}
              </div>
              {p.error && <div className="text-xs text-destructive">{p.error}</div>}
            </div>
            <div className="flex items-center gap-2">
              <PaymentStatusPill status={p.status} />
              {p.status === 'REVIEW' && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={apply.isPending && apply.variables === p.orderId}
                  onClick={() => {
                    if (
                      confirm(
                        'Checked this payment in the Dodo Payments dashboard? Applying gives the user the plan now.',
                      )
                    )
                      apply.mutate(p.orderId);
                  }}
                >
                  <CheckCircle2 /> Mark as reviewed and apply
                </Button>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default function TenantDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data, isLoading } = useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => get<Detail>(`/admin/users/${id}`),
  });
  if (isLoading || !data) return <Skeleton className="h-96 rounded-xl" />;
  const u = data.user;

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href="/admin/users">
          <ArrowLeft /> Users
        </Link>
      </Button>
      <PageHeader
        title={u.name}
        description={`${u.email}${data.agent?.businessName ? ` · ${data.agent.businessName}` : ''}`}
        actions={
          <>
            <Badge variant={u.planActive ? 'success' : 'secondary'}>{u.plan}</Badge>
            {u.status === 'SUSPENDED' && <Badge variant="destructive">Suspended</Badge>}
            <UserActionsMenu u={u} onDeleted={() => router.replace('/admin/users')} />
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ['AI replies (month)', data.usage.monthMessages],
          ['Total messages', data.usage.totalMessages],
          ['Customers', data.usage.contacts],
          ['Active skills', data.usage.skills],
          ['Tokens', data.usage.tokens],
        ].map(([l, v]) => (
          <Card key={l as string} className="p-4">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="text-xl font-semibold tabular-nums">{formatNumber(v as number)}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-y-2 text-sm">
            <span className="text-muted-foreground">Joined</span>
            <span>{formatDateTime(u.createdAt)}</span>
            <span className="text-muted-foreground">Last login</span>
            <span>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}</span>
            <span className="text-muted-foreground">Trial ends</span>
            <span>{u.trialEndsAt ? formatDateTime(u.trialEndsAt) : '—'}</span>
            <span className="text-muted-foreground">Subscription</span>
            <span>{u.subscriptionStatus ?? '—'}</span>
            <span className="text-muted-foreground">Period end</span>
            <span>{u.currentPeriodEnd ? formatDateTime(u.currentPeriodEnd) : '—'}</span>
            <span className="text-muted-foreground">Model</span>
            <span>{data.agent?.model ? `${data.agent.provider} / ${data.agent.model}` : 'No key'}</span>
            <span className="text-muted-foreground">Agent</span>
            <span>{data.agent?.isActive ? 'Active' : 'Paused'}</span>
            <span className="text-muted-foreground">Email verified</span>
            <span>{data.user.emailVerified ? 'Yes' : 'No'}</span>
            <span className="text-muted-foreground">Google</span>
            <span>
              {data.google?.status === 'CONNECTED'
                ? `${data.google.email ?? ''} (${data.google.services.join(', ')})`
                : (data.google?.status?.toLowerCase() ?? '—')}
            </span>
            <span className="text-muted-foreground">Sheets</span>
            <span>{data.sheets.map((s) => s.name).join(', ') || '—'}</span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Channels</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {!data.channels.length && <p className="text-sm text-muted-foreground">No channels.</p>}
            {data.channels.map((c) => (
              <div key={c.id} className="rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <ChannelIcon type={c.type} /> {c.name}
                    <span className="text-xs font-normal text-muted-foreground">{CHANNEL_LABEL[c.type]}</span>
                  </div>
                  <ChannelStatusBadge status={c.status} />
                </div>
                {c.lastError && <p className="mt-2 text-xs text-destructive">{c.lastError}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <SourceCard a={data.attribution} />
        <PaymentsCard userId={u.id} payments={data.payments} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {[
          ['Recent errors', data.errors],
          ['Recent logs', data.logs],
        ].map(([title, list]) => (
          <Card key={title as string}>
            <CardHeader>
              <CardTitle>{title as string}</CardTitle>
            </CardHeader>
            <CardContent className="max-h-96 divide-y overflow-y-auto">
              {(list as Log[]).length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
              {(list as Log[]).map((l) => {
                const Icon = ICON[l.level];
                return (
                  <div key={l.id} className="flex gap-2 py-2 text-sm">
                    <Icon
                      className={cn(
                        'mt-0.5 h-4 w-4 shrink-0',
                        l.level === 'ERROR'
                          ? 'text-destructive'
                          : l.level === 'WARN'
                            ? 'text-amber-600'
                            : 'text-sky-600',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p>{l.message}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.type} · {formatDateTime(l.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
