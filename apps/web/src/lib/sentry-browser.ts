/**
 * The browser SDK with error reporting only: the SDK defaults minus session pings, culture and
 * AI-conversation context. No tracing and no session replay (both were sampled at 0 anyway).
 * Only ever loaded by sentry-client.ts.
 */
import {
  breadcrumbsIntegration,
  browserApiErrorsIntegration,
  captureException,
  consoleIntegration,
  dedupeIntegration,
  functionToStringIntegration,
  globalHandlersIntegration,
  httpContextIntegration,
  eventFiltersIntegration,
  init,
  linkedErrorsIntegration,
} from '@sentry/browser';
import type { BrowserSentry } from './sentry-client';

export const browserSentry: BrowserSentry = {
  start(dsn) {
    init({
      dsn,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? 'production',
      // collect no personal data at all (SDK v11 collects these by default)
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
      defaultIntegrations: false,
      integrations: [
        eventFiltersIntegration(),
        functionToStringIntegration(),
        browserApiErrorsIntegration(),
        breadcrumbsIntegration(),
        consoleIntegration(),
        globalHandlersIntegration(),
        linkedErrorsIntegration(),
        dedupeIntegration(),
        httpContextIntegration(),
      ],
      tracesSampleRate: 0,
    });
  },
  capture(error) {
    captureException(error);
  },
};
