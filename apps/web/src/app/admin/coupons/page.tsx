'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, TicketPercent, Users } from 'lucide-react';
import type { PaymentDTO } from '@cowork/shared/types';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/form-controls';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/misc';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CopyField } from '@/components/copy-field';
import { PaymentStatusPill, paymentAmount } from '@/components/payments';
import { get, patch, post } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { usePublicPlans } from '@/lib/plans';
import { formatDateTime } from '@/lib/utils';

type PaidPlan = 'STARTER' | 'GROWTH';
type Coupon = {
  id: string;
  code: string;
  percentOff: number;
  affiliateName: string;
  note: string | null;
  active: boolean;
  maxRedemptions: number | null;
  expiresAt: string | null;
  plans: PaidPlan[];
  oncePerUser: boolean;
  createdAt: string;
  links: { signup: string; login: string };
  signups: number;
  paid: number;
  revenueInr: number;
};

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const expired = (c: Coupon) => !!c.expiresAt && new Date(c.expiresAt) <= new Date();
const usedUp = (c: Coupon) => c.maxRedemptions !== null && c.paid >= c.maxRedemptions;

function CouponState({ c }: { c: Coupon }) {
  if (!c.active) return <Badge variant="secondary">Off</Badge>;
  if (expired(c)) return <Badge variant="secondary">Expired</Badge>;
  if (usedUp(c)) return <Badge variant="secondary">Used up</Badge>;
  return <Badge variant="success">Active</Badge>;
}

type Form = {
  code: string;
  affiliateName: string;
  note: string;
  percentOff: string;
  maxRedemptions: string;
  expiresAt: string;
  plans: PaidPlan[];
  oncePerUser: boolean;
};

const EMPTY: Form = {
  code: '',
  affiliateName: '',
  note: '',
  percentOff: '10',
  maxRedemptions: '',
  expiresAt: '',
  plans: [],
  oncePerUser: true,
};

const toForm = (c: Coupon): Form => ({
  code: c.code,
  affiliateName: c.affiliateName,
  note: c.note ?? '',
  percentOff: String(c.percentOff),
  maxRedemptions: c.maxRedemptions === null ? '' : String(c.maxRedemptions),
  // the date input works in local days; the coupon stops at the end of that day
  expiresAt: c.expiresAt ? new Date(new Date(c.expiresAt).getTime() - 1).toLocaleDateString('en-CA') : '',
  plans: c.plans,
  oncePerUser: c.oncePerUser,
});

/** Create or edit. The code can't change after creation: it is already in shared links. */
function CouponDialog({ editing, onClose }: { editing: Coupon | null; onClose: (saved?: Coupon) => void }) {
  const plans = usePublicPlans().filter((p) => p.id !== 'TRIAL');
  const [f, setF] = useState<Form>(editing ? toForm(editing) : EMPTY);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const pct = Number(f.percentOff);
  const pctOk = Number.isInteger(pct) && pct >= 1 && pct <= 90;

  const save = useAction(
    async () => {
      const body = {
        affiliateName: f.affiliateName,
        note: f.note,
        percentOff: pct,
        maxRedemptions: f.maxRedemptions ? Number(f.maxRedemptions) : null,
        // end of the chosen day, in the admin's time zone
        expiresAt: f.expiresAt ? new Date(`${f.expiresAt}T23:59:59.999`).toISOString() : null,
        plans: f.plans,
        oncePerUser: f.oncePerUser,
      };
      const res = editing
        ? await patch<{ coupon: Coupon }>(`/admin/coupons/${editing.id}`, body)
        : await post<{ coupon: Coupon }>('/admin/coupons', { ...body, code: f.code });
      return res.coupon;
    },
    {
      success: editing ? 'Coupon saved' : 'Coupon created — copy the links below',
      invalidate: [['admin-coupons']],
      onSuccess: (c) => onClose(c),
    },
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${editing.code}` : 'New affiliate coupon'}</DialogTitle>
          <DialogDescription>
            Customers who use the code get this percentage off a paid plan. The price is checked again on our
            server at checkout.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(undefined);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Affiliate name" htmlFor="c-aff">
              <Input
                id="c-aff"
                required
                minLength={2}
                maxLength={80}
                value={f.affiliateName}
                placeholder="Ravi Kumar"
                onChange={(e) => set('affiliateName', e.target.value)}
              />
            </Field>
            <Field
              label="Discount (%)"
              htmlFor="c-pct"
              error={f.percentOff && !pctOk ? 'A whole number from 1 to 90' : undefined}
            >
              <Input
                id="c-pct"
                type="number"
                required
                min={1}
                max={90}
                step={1}
                value={f.percentOff}
                onChange={(e) => set('percentOff', e.target.value)}
              />
            </Field>
          </div>
          {editing ? (
            <p className="text-xs text-muted-foreground">
              Code <span className="font-mono font-medium text-foreground">{editing.code}</span> can&apos;t be
              changed because it is already in shared links. Create a new coupon for a new code.
            </p>
          ) : (
            <Field
              label="Code"
              htmlFor="c-code"
              hint="Leave empty to generate one. Letters, digits, - and _ (3–32)."
            >
              <Input
                id="c-code"
                value={f.code}
                maxLength={32}
                className="font-mono uppercase"
                placeholder="RAVI20"
                onChange={(e) => set('code', e.target.value.toUpperCase())}
              />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Usage limit" htmlFor="c-max" hint="Paid orders in total. Empty = no limit.">
              <Input
                id="c-max"
                type="number"
                min={1}
                step={1}
                value={f.maxRedemptions}
                placeholder="No limit"
                onChange={(e) => set('maxRedemptions', e.target.value)}
              />
            </Field>
            <Field label="Valid until" htmlFor="c-exp" hint="Last day it works. Empty = no end date.">
              <Input
                id="c-exp"
                type="date"
                value={f.expiresAt}
                onChange={(e) => set('expiresAt', e.target.value)}
              />
            </Field>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Plans</legend>
            <div className="flex flex-wrap gap-4">
              {plans.map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={f.plans.includes(p.id as PaidPlan)}
                    onCheckedChange={(v) =>
                      set('plans', v ? [...f.plans, p.id as PaidPlan] : f.plans.filter((x) => x !== p.id))
                    }
                  />
                  {p.name}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">None ticked = every paid plan.</p>
          </fieldset>
          <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm">
            <span>
              <span className="font-medium">Once per customer</span>
              <span className="block text-xs text-muted-foreground">
                Off = a customer can use it again on renewals.
              </span>
            </span>
            <Switch checked={f.oncePerUser} onCheckedChange={(v) => set('oncePerUser', v)} />
          </label>
          <Field label="Note (only admins see it)" htmlFor="c-note">
            <Input
              id="c-note"
              maxLength={200}
              value={f.note}
              placeholder="Commission 15%, paid monthly"
              onChange={(e) => set('note', e.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose()} disabled={save.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={save.isPending}
              disabled={!pctOk || f.affiliateName.trim().length < 2}
            >
              {editing ? 'Save' : 'Create coupon'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinksDialog({ coupon, onClose }: { coupon: Coupon; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share {coupon.code}</DialogTitle>
          <DialogDescription>
            Send these to {coupon.affiliateName}. Both links carry the coupon and UTM tags (source{' '}
            <span className="font-mono">{new URL(coupon.links.signup).searchParams.get('utm_source')}</span>,
            medium <span className="font-mono">affiliate</span>), so signups show where they came from.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <CopyField label="Signup link — new customers" value={coupon.links.signup} />
          <CopyField label="Login link — existing customers (opens Billing)" value={coupon.links.login} />
          <CopyField label="Code only" value={coupon.code} />
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Uses = {
  signups: { id: string; name: string; email: string; plan: string; createdAt: string }[];
  payments: (PaymentDTO & { user: { id: string; name: string; email: string } })[];
};

function UsesDialog({ coupon, onClose }: { coupon: Coupon; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-coupon-uses', coupon.id],
    queryFn: () => get<Uses>(`/admin/coupons/${coupon.id}/uses`),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {coupon.code} · {coupon.affiliateName}
          </DialogTitle>
          <DialogDescription>
            {coupon.paid} paid order{coupon.paid === 1 ? '' : 's'}, {inr(coupon.revenueInr)} before tax ·{' '}
            {coupon.signups} signup{coupon.signups === 1 ? '' : 's'} from the link
          </DialogDescription>
        </DialogHeader>
        {isLoading || !data ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : (
          <div className="space-y-6 text-sm">
            <section>
              <h3 className="mb-2 font-semibold">Orders with this coupon</h3>
              {!data.payments.length && <p className="text-muted-foreground">None yet.</p>}
              <div className="divide-y rounded-lg border">
                {data.payments.map((p) => (
                  <div
                    key={p.orderId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <Link href={`/admin/users/${p.user.id}`} className="font-medium hover:underline">
                        {p.user.name}
                      </Link>{' '}
                      <span className="text-muted-foreground">{p.user.email}</span>
                      <div className="text-xs text-muted-foreground">
                        {p.plan} · {paymentAmount(p)}
                        {p.listPriceInr ? ` (list ${inr(p.listPriceInr)})` : ''} ·{' '}
                        {formatDateTime(p.createdAt)}
                      </div>
                    </div>
                    <PaymentStatusPill status={p.status} />
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-2 font-semibold">Signed up with the link</h3>
              {!data.signups.length && <p className="text-muted-foreground">None yet.</p>}
              <div className="divide-y rounded-lg border">
                {data.signups.map((u) => (
                  <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span>
                      <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">
                        {u.name}
                      </Link>{' '}
                      <span className="text-muted-foreground">{u.email}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {u.plan} · {formatDateTime(u.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function AdminCoupons() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-coupons'],
    queryFn: () => get<{ coupons: Coupon[] }>('/admin/coupons'),
  });
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  const [sharing, setSharing] = useState<Coupon | null>(null);
  const [viewing, setViewing] = useState<Coupon | null>(null);
  const toggle = useAction((c: Coupon) => patch(`/admin/coupons/${c.id}`, { active: !c.active }), {
    invalidate: [['admin-coupons']],
  });

  return (
    <div>
      <PageHeader
        title="Coupons & affiliates"
        description="Discount codes for your affiliate team, with signup and login links that track where customers came from."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus /> New coupon
          </Button>
        }
      />
      {isLoading ? (
        <Skeleton className="h-60 rounded-xl" />
      ) : !data?.coupons.length ? (
        <EmptyState
          icon={TicketPercent}
          title="No coupons yet"
          description="Create one per affiliate, then send them the links."
        />
      ) : (
        <Card className="divide-y">
          {data.coupons.map((c) => (
            <div key={c.id} className="flex flex-col gap-3 px-4 py-4 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base font-semibold">{c.code}</span>
                  <Badge variant="outline">{c.percentOff}% off</Badge>
                  <CouponState c={c} />
                </div>
                <div className="mt-1 text-sm">
                  {c.affiliateName}
                  {c.note && <span className="text-muted-foreground"> · {c.note}</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{c.plans.length ? c.plans.join(', ') : 'All paid plans'}</span>
                  <span>
                    {c.maxRedemptions === null ? 'No limit' : `${c.paid} / ${c.maxRedemptions} used`}
                  </span>
                  <span>{c.oncePerUser ? 'Once per customer' : 'Reusable'}</span>
                  <span>{c.expiresAt ? `Until ${formatDateTime(c.expiresAt)}` : 'No end date'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewing(c)}
                className="grid grid-cols-3 gap-4 rounded-lg px-2 py-1 text-left text-sm hover:bg-muted"
                aria-label={`Uses of ${c.code}`}
              >
                <span>
                  <span className="block text-xs text-muted-foreground">Signups</span>
                  <span className="font-semibold tabular-nums">{c.signups}</span>
                </span>
                <span>
                  <span className="block text-xs text-muted-foreground">Paid</span>
                  <span className="font-semibold tabular-nums">{c.paid}</span>
                </span>
                <span>
                  <span className="block text-xs text-muted-foreground">Revenue</span>
                  <span className="font-semibold tabular-nums">{inr(c.revenueInr)}</span>
                </span>
              </button>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => setSharing(c)}>
                  Get links
                </Button>
                <Button size="sm" variant="outline" onClick={() => setViewing(c)}>
                  <Users /> Uses
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(c)} aria-label={`Edit ${c.code}`}>
                  <Pencil />
                </Button>
                <Switch
                  checked={c.active}
                  disabled={toggle.isPending}
                  onCheckedChange={() => toggle.mutate(c)}
                  aria-label={c.active ? `Switch off ${c.code}` : `Switch on ${c.code}`}
                />
              </div>
            </div>
          ))}
        </Card>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Revenue is the discounted price before tax for paid orders. Switching a coupon off stops new checkouts
        with it; links already shared stop giving the discount.
      </p>
      {editing && (
        <CouponDialog
          editing={editing === 'new' ? null : editing}
          onClose={(saved) => {
            const wasNew = editing === 'new';
            setEditing(null);
            if (saved && wasNew) setSharing(saved);
          }}
        />
      )}
      {sharing && <LinksDialog coupon={sharing} onClose={() => setSharing(null)} />}
      {viewing && <UsesDialog coupon={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
