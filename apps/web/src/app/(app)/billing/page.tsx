'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Info,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  TicketPercent,
  X,
  XCircle,
} from 'lucide-react';
import { BRAND, whatsappLink } from '@cowork/shared/brand';
import { limitLines, type PlanId, type PlanJSON } from '@cowork/shared/plans';
import type { PaymentDTO } from '@cowork/shared/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader, Progress, Skeleton } from '@/components/ui/misc';
import { Field } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip } from '@/components/ui/tooltip';
import { PaymentStatusPill, paymentAmount, providerLabel } from '@/components/payments';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { get, post } from '@/lib/api';
import { soldOnline } from '@/lib/plans';
import { storedCoupon } from '@/lib/attribution';
import { useAction, useMe } from '@/lib/hooks';
import { cn, formatDateTime } from '@/lib/utils';

type Usage = { used: number; limit: number | null };
type BillingRes = {
  plan: PlanId;
  planActive: boolean;
  trialEndsAt: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  usage: {
    messages: Usage;
    channels: Usage;
    skills: Usage;
    flows: Usage;
    documents: Usage;
    productRows: Usage;
  };
  plans: PlanJSON[];
  billingEnabled: boolean;
  history: { id: string; message: string; createdAt: string; level: string }[];
  payments: PaymentDTO[];
  /** the coupon from the user's signup link, while it can still be used */
  suggestedCoupon: { code: string; percentOff: number } | null;
};

function UsageRow({ label, u }: { label: string; u: Usage }) {
  const pct = u.limit ? (u.used / u.limit) * 100 : 0;
  return (
    <div className="rounded-2xl border border-border/80 bg-white p-4">
      <div className="mb-3 grid gap-1 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-display text-lg font-semibold tabular-nums">
          {u.used.toLocaleString('en-IN')} /{' '}
          {u.limit === null ? 'Unlimited' : u.limit.toLocaleString('en-IN')}
        </span>
      </div>
      <Progress value={u.limit === null ? 5 : pct} className={cn(pct >= 90 && '[&>div]:bg-destructive')} />
    </div>
  );
}

function BillingPage() {
  const { data: me } = useMe();
  const { data, isLoading } = useQuery({ queryKey: ['billing'], queryFn: () => get<BillingRes>('/billing') });
  const [buying, setBuying] = useState<PlanJSON | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  const buy = params.get('buy');

  // "Get <plan>" on the pricing page links here with ?buy=<plan>: open that plan's checkout once
  useEffect(() => {
    if (!buy || !data) return;
    const plan = data.plans.find((p) => p.id === buy);
    if (plan && soldOnline(data.billingEnabled, plan)) setBuying(plan);
    router.replace('/billing', { scroll: false });
  }, [buy, data, router]);

  if (isLoading || !data) return <Skeleton className="h-96 rounded-xl" />;
  const current = data.plans.find((p) => p.id === data.plan)!;

  return (
    <div>
      <PageHeader title="Billing" description="Your plan, usage and upgrades." />

      {!data.planActive && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
          <div>
            <p className="font-semibold text-destructive">Your agent has stopped replying.</p>
            <p className="text-muted-foreground">
              {data.plan === 'TRIAL' ? 'Your free trial has ended.' : 'Your plan is not active.'}{' '}
              {data.billingEnabled
                ? 'Choose a plan below to turn it back on instantly.'
                : 'Purchase a plan below to turn it back on.'}
            </p>
          </div>
        </div>
      )}

      <section className="mb-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-[#0f6b33] p-6 text-white shadow-[0_12px_30px_-12px_rgba(21,128,61,0.55)]">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" aria-hidden />
          <div className="text-sm text-white/80">Current plan</div>
          <div className="mt-1 flex items-center gap-3">
            <span className="font-display text-3xl font-semibold">{current.name}</span>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                data.planActive ? 'bg-white/20' : 'bg-red-500',
              )}
            >
              {data.planActive ? 'Active' : 'Inactive'}
            </span>
          </div>
          <div className="mt-4 text-sm text-white/85">
            {data.plan === 'TRIAL' && data.trialEndsAt
              ? `Trial ${data.planActive ? 'ends' : 'ended'} ${formatDateTime(data.trialEndsAt)}`
              : data.currentPeriodEnd
                ? `${data.planActive ? 'Renews / active until' : 'Expired on'} ${formatDateTime(data.currentPeriodEnd)}`
                : '—'}
          </div>
          {current.priceInr > 0 && (
            <div className="mt-6 font-display text-2xl font-semibold">
              ₹{current.priceInr.toLocaleString('en-IN')}
              <span className="text-sm font-normal text-white/75"> / month</span>
            </div>
          )}
          {data.plan !== 'TRIAL' && data.planActive && (
            <p className="mt-2 text-xs text-white/75">Pay again any time to add another period on top.</p>
          )}
        </div>
        <div>
          <h2 className="mb-3 font-display text-base font-semibold">Usage</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <UsageRow label="AI replies this month" u={data.usage.messages} />
            <UsageRow label="Channels" u={data.usage.channels} />
            <UsageRow label="Flows" u={data.usage.flows} />
            <UsageRow label="Knowledge sources" u={data.usage.documents} />
            <UsageRow label="Product rows" u={data.usage.productRows} />
            <UsageRow label="Active skills" u={data.usage.skills} />
          </div>
        </div>
      </section>

      <h2 className="mb-4 font-display text-xl font-semibold">Plans</h2>
      {data.billingEnabled && data.suggestedCoupon && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm">
          <TicketPercent className="h-4 w-4 shrink-0 text-primary" />
          <span>
            Your coupon <strong className="font-mono">{data.suggestedCoupon.code}</strong> gives{' '}
            <strong>{data.suggestedCoupon.percentOff}% off</strong>. It is filled in when you buy.
          </span>
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-3">
        {data.plans.map((p) => {
          const isCurrent = p.id === data.plan && data.planActive;
          const highlight = p.popular;
          return (
            <Card
              key={p.id}
              className={cn(
                'relative flex flex-col p-6',
                highlight && 'border-primary ring-2 ring-primary/20',
              )}
            >
              {highlight && (
                <Badge className="absolute -top-2.5 left-6 bg-primary text-primary-foreground">
                  <Crown /> Most popular
                </Badge>
              )}
              <h3 className="font-semibold">{p.name}</h3>
              <p className="text-sm text-muted-foreground">{p.tagline}</p>
              <p className="mt-4 font-display text-4xl font-semibold">
                {p.priceInr === 0 ? 'Free' : `₹${p.priceInr.toLocaleString('en-IN')}`}
                {p.priceInr > 0 && (
                  <span className="text-base font-normal text-muted-foreground">
                    {' '}
                    / {p.durationDays} days
                  </span>
                )}
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {[...limitLines(p), ...p.features].map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="h-4 w-4 text-primary" /> {f}
                  </li>
                ))}
              </ul>
              {p.id === 'TRIAL' ? (
                <Button variant="outline" className="mt-6" disabled>
                  {data.plan === 'TRIAL'
                    ? data.planActive
                      ? 'Current plan'
                      : 'Trial used'
                    : 'Included at signup'}
                </Button>
              ) : !soldOnline(data.billingEnabled, p) ? (
                <Button className="mt-6" variant={highlight ? 'default' : 'outline'} asChild>
                  <a
                    href={whatsappLink(
                      `Hi! I'd like to upgrade my ${BRAND.name} account (${me?.email ?? ''}) to the ${p.name} plan.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle /> {isCurrent ? 'Current plan' : `Get ${p.name} — contact us`}
                  </a>
                </Button>
              ) : (
                <Button
                  className="mt-6"
                  variant={highlight ? 'default' : 'outline'}
                  onClick={() => setBuying(p)}
                >
                  <CreditCard />{' '}
                  {isCurrent
                    ? `Add ${p.durationDays} more days`
                    : data.plan === p.id
                      ? `Renew ${p.name}`
                      : `Buy ${p.name}`}
                </Button>
              )}
            </Card>
          );
        })}
      </div>
      {data.billingEnabled ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> Payments are processed securely by Dodo Payments
          (UPI, cards). Dodo Payments is the merchant of record for this purchase. One-time payment — nothing
          renews automatically.
        </p>
      ) : (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="h-4 w-4" /> Online payments are coming soon. To upgrade today, WhatsApp us
          at{' '}
          <a
            className="font-medium text-primary hover:underline"
            href={whatsappLink(`Hi! I'd like to upgrade my ${BRAND.name} account.`)}
            target="_blank"
            rel="noreferrer"
          >
            {BRAND.phoneDisplay}
          </a>{' '}
          or email{' '}
          <a className="font-medium text-primary hover:underline" href={`mailto:${BRAND.email}`}>
            {BRAND.email}
          </a>
          .
        </p>
      )}

      {data.payments.length > 0 && (
        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Payments</CardTitle>
          </CardHeader>
          <CardContent className="divide-y text-sm">
            {data.payments.map((p) => (
              <div key={p.orderId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  {data.plans.find((x) => x.id === p.plan)?.name ?? p.plan} · {paymentAmount(p)} ·{' '}
                  {p.durationDays} days
                  {p.couponCode && (
                    <span className="text-primary">
                      {' '}
                      · {p.discountPercent}% off with {p.couponCode}
                    </span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    Order {p.orderId} ·{' '}
                    <Tooltip
                      side="top"
                      content={p.providerPaymentId ? `Payment ID ${p.providerPaymentId}` : 'No payment ID'}
                    >
                      <span className="cursor-help underline decoration-dotted underline-offset-2">
                        {providerLabel(p.provider)}
                      </span>
                    </Tooltip>
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <PaymentStatusPill status={p.status} />
                  <span className="text-muted-foreground">
                    {formatDateTime(p.refundedAt ?? p.paidAt ?? p.createdAt)}
                  </span>
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {data.history.length > 0 && (
        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Billing history</CardTitle>
          </CardHeader>
          <CardContent className="divide-y text-sm">
            {data.history.map((h) => (
              <div key={h.id} className="flex justify-between gap-4 py-2">
                <span>{h.message}</span>
                <span className="shrink-0 text-muted-foreground">{formatDateTime(h.createdAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {buying && (
        <CheckoutDialog
          plan={buying}
          initialCoupon={data.suggestedCoupon?.code ?? storedCoupon()}
          onClose={() => setBuying(null)}
        />
      )}
    </div>
  );
}

/** Billing countries offered at checkout; India first (INR + UPI). Dodo accepts ISO alpha-2 codes. */
const COUNTRIES = [
  'IN',
  'AE',
  'AU',
  'BD',
  'BH',
  'CA',
  'DE',
  'FR',
  'GB',
  'IE',
  'KW',
  'LK',
  'MY',
  'NL',
  'NP',
  'NZ',
  'OM',
  'QA',
  'SA',
  'SG',
  'US',
  'ZA',
];

function countryName(code: string) {
  try {
    return new Intl.DisplayNames(['en-IN'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

type CouponQuote = { code: string; percentOff: number; priceInr: number; discountedInr: number };

/** Coupon box: checks the code with the server and shows the new price; the server checks it again. */
function useCoupon(plan: PlanJSON, initial: string | null) {
  const [code, setCode] = useState(initial ?? '');
  const [quote, setQuote] = useState<CouponQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function apply(value = code) {
    const c = value.trim().toUpperCase();
    setError(null);
    setQuote(null);
    if (!c) return;
    setChecking(true);
    try {
      setQuote(await post<CouponQuote>('/billing/coupon', { code: c, plan: plan.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check this coupon');
    } finally {
      setChecking(false);
    }
  }

  // a coupon from the user's affiliate link is checked as soon as the dialog opens
  useEffect(() => {
    if (initial) void apply(initial);
  }, []);

  const remove = () => {
    setCode('');
    setQuote(null);
    setError(null);
  };
  return { code, setCode, quote, error, checking, apply, remove };
}

function CheckoutDialog({
  plan,
  initialCoupon,
  onClose,
}: {
  plan: PlanJSON;
  initialCoupon: string | null;
  onClose: () => void;
}) {
  const [country, setCountry] = useState('IN');
  const coupon = useCoupon(plan, initialCoupon);
  const pay = useAction(async () => {
    const order = await post<{ orderId: string; checkoutUrl: string }>('/billing/checkout', {
      plan: plan.id,
      country,
      // only a code the server accepted; a typed but unchecked code is not sent
      ...(coupon.quote ? { coupon: coupon.quote.code } : {}),
    });
    // leaves this page for Dodo's hosted checkout; the customer comes back to /billing?order=…
    window.location.href = order.checkoutUrl;
    // keep the button busy while the browser navigates away
    await new Promise(() => undefined);
  }, {});
  return (
    <Dialog open onOpenChange={(o) => !o && !pay.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Buy {plan.name}</DialogTitle>
          <DialogDescription>
            One-time payment for {plan.durationDays} days. Nothing renews automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-baseline justify-between rounded-xl bg-primary-soft p-4">
          <span className="font-medium">
            {plan.name}
            {coupon.quote && (
              <span className="block text-xs font-normal text-primary">
                {coupon.quote.percentOff}% off with {coupon.quote.code}
              </span>
            )}
          </span>
          <span className="text-right">
            {coupon.quote && (
              <span className="mr-2 text-sm text-muted-foreground line-through">
                ₹{coupon.quote.priceInr.toLocaleString('en-IN')}
              </span>
            )}
            <span className="font-display text-2xl font-semibold">
              ₹{(coupon.quote?.discountedInr ?? plan.priceInr).toLocaleString('en-IN')}
            </span>
          </span>
        </div>
        <Field label="Coupon code" htmlFor="pay-coupon" error={coupon.error ?? undefined}>
          <div className="flex gap-2">
            <Input
              id="pay-coupon"
              value={coupon.code}
              placeholder="Optional"
              autoComplete="off"
              className="font-mono uppercase"
              disabled={!!coupon.quote || pay.isPending}
              onChange={(e) => coupon.setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void coupon.apply();
                }
              }}
            />
            {coupon.quote ? (
              <Button variant="outline" onClick={coupon.remove} disabled={pay.isPending}>
                <X /> Remove
              </Button>
            ) : (
              <Button
                variant="outline"
                loading={coupon.checking}
                disabled={!coupon.code.trim()}
                onClick={() => void coupon.apply()}
              >
                <TicketPercent /> Apply
              </Button>
            )}
          </div>
        </Field>
        <Field
          label="Billing country"
          htmlFor="pay-country"
          hint={
            country === 'IN'
              ? 'Pay in rupees with UPI or a card.'
              : 'Pay by card. Your bank may convert the amount to your currency.'
          }
        >
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger id="pay-country">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COUNTRIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {countryName(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <p className="text-xs text-muted-foreground">
          Applicable taxes (such as GST) are calculated on the next page before you pay.
        </p>
        <Button className="w-full" size="lg" loading={pay.isPending} onClick={() => pay.mutate(undefined)}>
          <CreditCard /> Continue to secure payment
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> Processed by Dodo Payments, the merchant of record
          for this purchase.
        </p>
      </DialogContent>
    </Dialog>
  );
}

const POLL_MS = 2000;
const POLL_FOR_MS = 60_000;
const SLOW_POLL_MS = 15_000;

/**
 * After Dodo sends the customer back (/billing?order=…&payment_id=…&status=…): the server confirms
 * the payment with Dodo; this page only shows what the server says.
 */
function PaymentReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const orderId = params.get('order');
  const paymentId = params.get('payment_id');
  const cancelled = params.get('cancelled') === '1';
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!orderId || cancelled) return;
    setSlow(false);
    const t = setTimeout(() => setSlow(true), POLL_FOR_MS);
    return () => clearTimeout(t);
  }, [orderId, cancelled]);
  const { data, refetch, isFetching } = useQuery({
    queryKey: ['payment', orderId, paymentId],
    queryFn: () =>
      get<{ payment: PaymentDTO }>(
        `/billing/orders/${encodeURIComponent(orderId!)}${paymentId ? `?payment_id=${encodeURIComponent(paymentId)}` : ''}`,
      ),
    enabled: !!orderId && !cancelled,
    // every 2 s for a minute, then every 15 s ("we'll update this page automatically")
    refetchInterval: (q) =>
      q.state.data?.payment.status === 'CREATED' ? (slow ? SLOW_POLL_MS : POLL_MS) : false,
  });
  const billing = useQuery({ queryKey: ['billing'], queryFn: () => get<BillingRes>('/billing') });
  const status = data?.payment.status;
  useEffect(() => {
    if (status && status !== 'CREATED') {
      qc.invalidateQueries({ queryKey: ['billing'] });
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    }
  }, [status, qc]);
  if (!orderId) return null;
  const close = () => router.replace('/billing', { scroll: false });
  const planName = data
    ? (billing.data?.plans.find((p) => p.id === data.payment.plan)?.name ?? data.payment.plan)
    : '';
  const until = billing.data?.currentPeriodEnd;

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="text-center sm:max-w-sm">
        {cancelled ? (
          <>
            <XCircle className="mx-auto h-14 w-14 text-muted-foreground" />
            <DialogTitle className="text-xl">Payment cancelled</DialogTitle>
            <DialogDescription>
              Nothing was charged. You can buy a plan whenever you’re ready.
            </DialogDescription>
            <Button onClick={close}>Back to plans</Button>
          </>
        ) : status === 'PAID' ? (
          <>
            <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
            <DialogTitle className="text-xl">Payment successful</DialogTitle>
            <DialogDescription>
              Your {planName} plan is active{until ? ` until ${formatDateTime(until)}` : ''}.
            </DialogDescription>
            <Button onClick={close}>Continue</Button>
          </>
        ) : status === 'FAILED' || status === 'CANCELLED' ? (
          <>
            <XCircle className="mx-auto h-14 w-14 text-destructive" />
            <DialogTitle className="text-xl">Payment not completed</DialogTitle>
            <DialogDescription>
              {data!.payment.error ?? 'No money was taken.'} You can try again.
            </DialogDescription>
            <Button onClick={close}>Back to plans</Button>
          </>
        ) : status === 'REVIEW' ? (
          <>
            <Clock className="mx-auto h-14 w-14 text-amber-600" />
            <DialogTitle className="text-xl">We’re checking your payment</DialogTitle>
            <DialogDescription>
              Your payment was received but needs a quick check by our team. We’ll activate your plan shortly
              — no need to pay again. Questions? WhatsApp {BRAND.phoneDisplay}.
            </DialogDescription>
            <Button onClick={close}>OK</Button>
          </>
        ) : status === 'REFUNDED' ? (
          <>
            <Info className="mx-auto h-14 w-14 text-sky-600" />
            <DialogTitle className="text-xl">Payment refunded</DialogTitle>
            <DialogDescription>This payment was refunded to your original payment method.</DialogDescription>
            <Button onClick={close}>OK</Button>
          </>
        ) : slow ? (
          <>
            <Clock className="mx-auto h-12 w-12 text-primary" />
            <DialogTitle className="text-xl">Still processing</DialogTitle>
            <DialogDescription>
              Your bank hasn’t confirmed the payment yet. We’ll update this page automatically, and your plan
              starts as soon as it’s confirmed. Don’t pay again.
            </DialogDescription>
            <div className="flex justify-center gap-2">
              <Button variant="outline" onClick={() => refetch()} loading={isFetching}>
                <RefreshCw /> Refresh
              </Button>
              <Button variant="ghost" onClick={close}>
                Close
              </Button>
            </div>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
            <DialogTitle className="text-xl">Confirming your payment…</DialogTitle>
            <DialogDescription>This usually takes a few seconds.</DialogDescription>
            <Button variant="outline" onClick={close}>
              Close
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function BillingRoute() {
  return (
    <Suspense>
      <BillingPage />
      <PaymentReturn />
    </Suspense>
  );
}
