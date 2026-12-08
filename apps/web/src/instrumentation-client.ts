// Browser error tracking (audit H4). Off unless NEXT_PUBLIC_SENTRY_DSN was set at build time. No session replay.
// The SDK is a separate chunk fetched after the page loads, and only when a DSN is set (docs/OPTIMIZATION.md F1).
// There is no onRouterTransitionStart export: navigation spans need tracing, which is sampled at 0.
import { initBrowserSentry } from '@/lib/sentry-client';

initBrowserSentry({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN });
