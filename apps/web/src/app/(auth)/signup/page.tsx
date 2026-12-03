'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Clock, TicketPercent } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { get, post } from '@/lib/api';
import { getAttribution, storedCoupon } from '@/lib/attribution';

type CouponInfo = { code: string; percentOff: number };

/** "20% off" banner when the visitor came through an affiliate link. */
function useLinkCoupon() {
  const [coupon, setCoupon] = useState<CouponInfo | null>(null);
  useEffect(() => {
    // the URL first: this effect runs before the app-wide one that stores it
    const fromUrl = new URLSearchParams(window.location.search).get('coupon');
    const code = fromUrl?.trim().toUpperCase() || storedCoupon();
    if (!code) return;
    get<CouponInfo>(`/public/coupons/${encodeURIComponent(code)}`)
      .then(setCoupon)
      .catch(() => setCoupon(null));
  }, []);
  return coupon;
}

export default function SignupPage() {
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const coupon = useLinkCoupon();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    try {
      const res = await post<{ created: boolean; email: string }>('/auth/signup', {
        name: fd.get('name'),
        businessName: fd.get('businessName') || undefined,
        email: fd.get('email'),
        password: fd.get('password'),
        attribution: getAttribution(),
      });
      toast.success('Account created! Sign in with your email and password.');
      router.push(`/login?email=${encodeURIComponent(res.email)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Signup failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1 className="font-display text-3xl font-semibold">Create your agent</h1>
      <p className="mt-1 text-sm text-muted-foreground">Free for 7 days on Telegram. No card needed.</p>
      <div className="mb-6 mt-4 inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
        <Clock className="h-3.5 w-3.5" /> 7-day free trial starts as soon as you sign up
      </div>
      {coupon && (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-primary/30 bg-primary-soft p-3 text-sm">
          <TicketPercent className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>
            Coupon <strong className="font-mono">{coupon.code}</strong> applied:{' '}
            <strong>{coupon.percentOff}% off</strong> when you buy a plan. It is filled in for you at
            checkout.
          </span>
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Your name" htmlFor="name">
          <Input
            id="name"
            name="name"
            required
            minLength={2}
            autoComplete="name"
            placeholder="Priya Sharma"
          />
        </Field>
        <Field label="Business name" htmlFor="businessName">
          <Input id="businessName" name="businessName" placeholder="Sharma Dental Clinic" />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@business.com"
          />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters">
          <Input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
