/**
 * Browser error tracking (audit H4), loaded lazily (docs/OPTIMIZATION.md F1).
 *
 * Nothing is downloaded when NEXT_PUBLIC_SENTRY_DSN is empty. When it is set, the SDK is fetched
 * after the page has loaded and the browser is idle, so it never competes with the page itself.
 * Errors thrown before that are queued and reported once the SDK is ready.
 */

export interface BrowserSentry {
  start(dsn: string): void;
  capture(error: unknown): void;
}

type Target = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export interface InitOptions {
  dsn: string | undefined;
  /** fetches the SDK (default: a separate chunk with @sentry/browser) */
  load?: () => Promise<BrowserSentry>;
  /** when to fetch it (default: after `load`, when the browser is idle) */
  schedule?: (run: () => void) => void;
  /** where early errors are listened for (default: window) */
  target?: Target;
}

const MAX_EARLY = 10;

function afterLoadWhenIdle(run: () => void) {
  const idle = () =>
    'requestIdleCallback' in window
      ? window.requestIdleCallback(run, { timeout: 5000 })
      : setTimeout(run, 1000);
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

/** Returns true when Sentry was scheduled to load, false when it is switched off (no DSN). */
export function initBrowserSentry({
  dsn,
  load = () => import('./sentry-browser').then((m) => m.browserSentry),
  schedule = afterLoadWhenIdle,
  target = typeof window === 'undefined' ? undefined : window,
}: InitOptions): boolean {
  if (!dsn || !target) return false;

  const early: unknown[] = [];
  const onError = (e: Event) => {
    if (early.length < MAX_EARLY) early.push((e as ErrorEvent).error ?? (e as ErrorEvent).message);
  };
  const onRejection = (e: Event) => {
    if (early.length < MAX_EARLY) early.push((e as PromiseRejectionEvent).reason);
  };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);

  schedule(() => {
    load()
      .then((sdk) => {
        sdk.start(dsn);
        target.removeEventListener('error', onError);
        target.removeEventListener('unhandledrejection', onRejection);
        for (const err of early.splice(0)) sdk.capture(err);
      })
      .catch(() => {
        /* blocked by an ad blocker or offline: error tracking stays off for this page */
      });
  });
  return true;
}
