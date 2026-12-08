import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { reqSerializer, RequestLogController, requestLogLevel } from '../src/lib/logger.js';
import { call, getApp, signup } from './helpers.js';

describe('request ids and log hygiene (M6, L3)', () => {
  it('every response carries a request id; a sane incoming id is kept', async () => {
    const app = await getApp();
    const fresh = await app.inject({ method: 'GET', url: '/health' });
    expect(fresh.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const kept = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'edge-abc.123' },
    });
    expect(kept.headers['x-request-id']).toBe('edge-abc.123');
    const junk = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': `${'x'.repeat(80)}<script>` },
    });
    expect(junk.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const s = await signup();
    expect((await call(s, 'GET', '/api/auth/me')).headers['x-request-id']).toBeTruthy();
  });

  it('API responses are never cached, except the public plan list (L7)', async () => {
    const app = await getApp();
    const s = await signup();
    expect((await call(s, 'GET', '/api/auth/me')).headers['cache-control']).toBe('private, no-store');
    expect((await app.inject({ method: 'GET', url: '/api/public/plans' })).headers['cache-control']).toBe(
      'public, max-age=60',
    );
  });

  it('logged URLs drop the query string', () => {
    expect(
      reqSerializer({ method: 'GET', url: '/api/integrations/google/callback?code=SECRET&state=x', id: '1' }),
    ).toEqual({
      method: 'GET',
      url: '/api/integrations/google/callback',
      id: '1',
    });
  });

  it('logs one line per request: info for errors and slow responses, debug otherwise (B8)', async () => {
    const ctl = new RequestLogController();
    const log = { info: vi.fn(), debug: vi.fn(), error: vi.fn() };
    const req = { method: 'GET', url: '/api/conversations?x=1', id: 'r1' } as unknown as FastifyRequest;
    const reply = (statusCode: number, elapsedTime: number) =>
      ({ statusCode, elapsedTime, log }) as unknown as FastifyReply;

    ctl.incomingRequest(); // no "incoming request" line
    ctl.requestCompleted(null, req, reply(200, 12)); // a poll
    ctl.requestCompleted(null, req, reply(404, 3));
    ctl.requestCompleted(null, req, reply(200, 1500)); // slow
    expect(log.debug).toHaveBeenCalledTimes(1);
    expect(log.info).toHaveBeenCalledTimes(2);
    expect(log.debug.mock.calls[0]).toEqual([
      { req, res: reply(200, 12), responseTime: 12 },
      'request completed',
    ]);
    const err = new Error('boom');
    ctl.requestCompleted(err, req, reply(500, 5));
    expect(log.error).toHaveBeenCalledWith(expect.objectContaining({ err }), 'request errored');

    expect(requestLogLevel(200, 12)).toBe('debug');
    expect(requestLogLevel(304, 999)).toBe('debug');
    expect(requestLogLevel(200, 1001)).toBe('info');
    expect(requestLogLevel(400, 3)).toBe('info');
    expect(requestLogLevel(404, 3)).toBe('info');
    expect(requestLogLevel(500, 3)).toBe('info');
  });
});
