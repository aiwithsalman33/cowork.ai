'use client';
import { useQuery } from '@tanstack/react-query';
import { PLANS, planToJSON, type PlanJSON } from '@cowork/shared/plans';
import { get } from './api';

const DEFAULTS = Object.values(PLANS).map(planToJSON);

type PublicPlans = { plans: PlanJSON[]; billingEnabled?: boolean };
const publicPlansQuery = {
  queryKey: ['public-plans'],
  queryFn: () => get<PublicPlans>('/public/plans'),
  staleTime: 5 * 60_000,
};

/** Plans as configured by the admin; the built-in defaults until they load. */
export function usePublicPlans() {
  const { data } = useQuery({ ...publicPlansQuery, select: (r: PublicPlans) => r.plans });
  return data ?? DEFAULTS;
}

/** True once the server says online payments are on. False while loading, so nobody is sent to a dead checkout. */
export function usePublicBillingEnabled() {
  const { data } = useQuery({ ...publicPlansQuery, select: (r: PublicPlans) => r.billingEnabled === true });
  return data ?? false;
}

/** A plan is sold online when payments are on and the admin has set its Dodo product. */
export const soldOnline = (billingEnabled: boolean, p: PlanJSON) =>
  billingEnabled && p.priceInr > 0 && !!p.dodoProductId;

export const limitText = (n: number | null) => (n === null ? 'Unlimited' : n.toLocaleString('en-IN'));
