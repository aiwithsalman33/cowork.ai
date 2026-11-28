import { afterEach, describe, expect, it } from 'vitest';
import { invalidateFlags, isFlagEnabled, V2_FLAGS } from '../src/services/flags.js';
import { call, prisma, signup } from './helpers.js';

afterEach(async () => {
  await prisma.featureFlag.deleteMany({ where: { key: { in: Object.keys(V2_FLAGS) } } });
  invalidateFlags();
});

describe('v2 feature flags', () => {
  it('missing row is ON outside production', async () => {
    await prisma.featureFlag.deleteMany({ where: { key: 'flows' } });
    invalidateFlags();
    expect(await isFlagEnabled('flows')).toBe(true);
  });

  it('/auth/me exposes the flags and follows the admin switch', async () => {
    const s = await signup();
    const me = await call(s, 'GET', '/api/auth/me');
    expect(me.json().user.features).toEqual({ flows: true, knowledge_docs: true, product_sheets: true });
    await prisma.featureFlag.upsert({
      where: { key: 'product_sheets' },
      create: { key: 'product_sheets', enabled: false },
      update: { enabled: false },
    });
    invalidateFlags();
    const me2 = await call(s, 'GET', '/api/auth/me');
    expect(me2.json().user.features.product_sheets).toBe(false);
  });
});
