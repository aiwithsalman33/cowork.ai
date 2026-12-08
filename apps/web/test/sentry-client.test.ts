import { describe, expect, it, vi } from 'vitest';
import { initBrowserSentry, type BrowserSentry } from '../src/lib/sentry-client';

function fakeSdk() {
  const sdk: BrowserSentry & { started: string[]; captured: unknown[] } = {
    started: [],
    captured: [],
    start: (dsn) => void sdk.started.push(dsn),
    capture: (err) => void sdk.captured.push(err),
  };
  return sdk;
}

describe('initBrowserSentry (docs/OPTIMIZATION.md F1)', () => {
  it('loads nothing and listens to nothing when there is no DSN', () => {
    const load = vi.fn();
    const schedule = vi.fn();
    const target = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    for (const dsn of [undefined, '']) {
      expect(initBrowserSentry({ dsn, load, schedule, target })).toBe(false);
    }
    expect(load).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
    expect(target.addEventListener).not.toHaveBeenCalled();
  });

  it('does not touch the default loader when there is no DSN', () => {
    // no `load` passed: the real dynamic import must not run either
    expect(initBrowserSentry({ dsn: undefined, schedule: vi.fn(), target: new EventTarget() })).toBe(false);
  });

  it('with a DSN, loads the SDK only when the scheduler says so, then starts it', async () => {
    const sdk = fakeSdk();
    const load = vi.fn(async () => sdk);
    let run: (() => void) | undefined;
    const ok = initBrowserSentry({
      dsn: 'https://key@o1.ingest.sentry.io/1',
      load,
      schedule: (fn) => (run = fn),
      target: new EventTarget(),
    });
    expect(ok).toBe(true);
    expect(load).not.toHaveBeenCalled(); // not during page load
    run!();
    await vi.waitFor(() => expect(sdk.started).toEqual(['https://key@o1.ingest.sentry.io/1']));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reports errors that happened before the SDK arrived, then stops listening', async () => {
    const sdk = fakeSdk();
    const target = new EventTarget();
    let run: (() => void) | undefined;
    initBrowserSentry({ dsn: 'https://k@s/1', load: async () => sdk, schedule: (fn) => (run = fn), target });
    const boom = new Error('early');
    target.dispatchEvent(Object.assign(new Event('error'), { error: boom }));
    target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'rejected' }));
    run!();
    await vi.waitFor(() => expect(sdk.captured).toEqual([boom, 'rejected']));
    target.dispatchEvent(Object.assign(new Event('error'), { error: new Error('late') }));
    expect(sdk.captured).toHaveLength(2); // later errors go to the SDK's own handlers
  });

  it('stays quiet when the SDK cannot be fetched (ad blocker, offline)', async () => {
    let run: (() => void) | undefined;
    initBrowserSentry({
      dsn: 'https://k@s/1',
      load: () => Promise.reject(new Error('blocked')),
      schedule: (fn) => (run = fn),
      target: new EventTarget(),
    });
    expect(() => run!()).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});
