'use client';
import type { PaymentDTO, PaymentStatus } from '@cowork/shared/types';
import { StatusPill, type BadgeVariant } from '@/components/ui/badge';

const STATUS: Record<PaymentStatus, { label: string; variant: BadgeVariant }> = {
  PAID: { label: 'Paid', variant: 'success' },
  CREATED: { label: 'Pending', variant: 'secondary' },
  FAILED: { label: 'Not completed', variant: 'destructive' },
  CANCELLED: { label: 'Cancelled', variant: 'secondary' },
  REFUNDED: { label: 'Refunded', variant: 'info' },
  REVIEW: { label: 'Under review', variant: 'warning' },
};

export function PaymentStatusPill({ status }: { status: PaymentStatus }) {
  const s = STATUS[status] ?? { label: status, variant: 'secondary' as const };
  return <StatusPill variant={s.variant}>{s.label}</StatusPill>;
}

/** "Dodo Payments" for new rows; older rows show the stored provider name, capitalised. */
export function providerLabel(provider: string) {
  if (provider === 'dodo') return 'Dodo Payments';
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

const inr = (rupees: number) => `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** "₹499" or, when the provider reported it, "₹588.82 incl. ₹89.82 tax". */
export function paymentAmount(p: PaymentDTO) {
  if (p.amountPaidMinor == null) return inr(p.amountInr);
  if (p.currency !== 'INR') return `${p.currency} ${(p.amountPaidMinor / 100).toFixed(2)}`;
  const total = inr(p.amountPaidMinor / 100);
  return p.taxMinor ? `${total} incl. ${inr(p.taxMinor / 100)} tax` : total;
}
