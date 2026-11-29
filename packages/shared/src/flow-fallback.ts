/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/fallback.ts and timeout.ts.
 * Pure policy helpers for "the customer's reply wasn't understood" and "the customer went quiet".
 * Changes from wacrm: our policy also supports handing the message to the AI agent, and the
 * exhaust option can be ai_agent / human_handoff / end.
 */
import type { FallbackPolicy } from './flows.js';

export interface FallbackConfig {
  /** what to do with an unknown reply */
  onUnknown: FallbackPolicy;
  /** how many times to re-ask before giving up (reprompt only) */
  maxReprompts: number;
  /** after the last reprompt */
  onExhaust: 'ai_agent' | 'human_handoff' | 'end';
  /** a question left unanswered this long ends the run */
  timeoutHours: number;
}

export const MAX_FLOW_TIMEOUT_HOURS = 72;
export const DEFAULT_FALLBACK: FallbackConfig = {
  onUnknown: 'reprompt',
  maxReprompts: 2,
  onExhaust: 'ai_agent',
  timeoutHours: 24,
};

/** Normalises whatever is stored (old flows only have the policy string) into a full config. */
export function resolveFallback(policy: unknown, config?: unknown): FallbackConfig {
  const c = (config && typeof config === 'object' ? config : {}) as Partial<FallbackConfig>;
  const onUnknown: FallbackPolicy =
    policy === 'reprompt' || policy === 'ai_agent' || policy === 'human_handoff' || policy === 'ignore'
      ? policy
      : DEFAULT_FALLBACK.onUnknown;
  return {
    onUnknown,
    maxReprompts:
      typeof c.maxReprompts === 'number' && c.maxReprompts >= 0
        ? Math.min(5, Math.floor(c.maxReprompts))
        : DEFAULT_FALLBACK.maxReprompts,
    onExhaust:
      c.onExhaust === 'ai_agent' || c.onExhaust === 'human_handoff' || c.onExhaust === 'end'
        ? c.onExhaust
        : DEFAULT_FALLBACK.onExhaust,
    timeoutHours:
      typeof c.timeoutHours === 'number' && c.timeoutHours > 0
        ? Math.min(c.timeoutHours, MAX_FLOW_TIMEOUT_HOURS)
        : DEFAULT_FALLBACK.timeoutHours,
  };
}

export type FallbackAction =
  | { type: 'reprompt' }
  | { type: 'ai_agent' }
  | { type: 'human_handoff' }
  | { type: 'end' }
  | { type: 'ignore' };

/** `repromptCount` is the count AFTER incrementing (1 = first reprompt). */
export function decideFallback(cfg: FallbackConfig, repromptCount: number): FallbackAction {
  if (cfg.onUnknown === 'ignore') return { type: 'ignore' };
  if (cfg.onUnknown === 'ai_agent') return { type: 'ai_agent' };
  if (cfg.onUnknown === 'human_handoff') return { type: 'human_handoff' };
  if (repromptCount <= cfg.maxReprompts) return { type: 'reprompt' };
  return { type: cfg.onExhaust };
}

export interface RunTimeoutCheck {
  timedOut: boolean;
  ageHours: number;
  policyHours: number;
}

/** Has a run waiting for an answer since `waitingSince` passed its flow's timeout? */
export function checkRunTimeout(
  waitingSince: Date | string,
  cfg: FallbackConfig,
  now: Date,
): RunTimeoutCheck {
  const since = new Date(waitingSince).getTime();
  const ageHours = Number.isFinite(since) ? (now.getTime() - since) / 3_600_000 : 0;
  return { timedOut: ageHours >= cfg.timeoutHours, ageHours, policyHours: cfg.timeoutHours };
}
