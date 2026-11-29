import { describe, expect, it } from 'vitest';
import { invalidateFlags, isFlagEnabled, v2FlagDefault, V2_FLAGS } from '../src/services/flags.js';
import { call, prisma, signup } from './helpers.js';

describe('v3 part 1', () => {
  it('Schedules are gone: every /api/schedules route answers 404', async () => {
    const s = await signup();
    for (const [m, url] of [
      ['GET', '/api/schedules'],
      ['POST', '/api/schedules'],
      ['PATCH', '/api/schedules/x'],
      ['DELETE', '/api/schedules/x'],
    ] as const)
      expect(
        (await call(s, m, url, m === 'GET' || m === 'DELETE' ? undefined : {})).statusCode,
        `${m} ${url}`,
      ).toBe(404);
  });

  it('v2 features are on by default and still work as admin kill switches', async () => {
    expect(v2FlagDefault()).toBe(true);
    const s = await signup();
    const me = (await call(s, 'GET', '/api/auth/me')).json().user;
    expect(me.features).toEqual({ flows: true, knowledge_docs: true, product_sheets: true });
    const key = Object.keys(V2_FLAGS)[0]!;
    await prisma.featureFlag.upsert({
      where: { key },
      create: { key, enabled: false },
      update: { enabled: false },
    });
    invalidateFlags();
    try {
      expect(await isFlagEnabled(key, s.userId)).toBe(false);
    } finally {
      await prisma.featureFlag.update({ where: { key }, data: { enabled: true } });
      invalidateFlags();
    }
  });
});
