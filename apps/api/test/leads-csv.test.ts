import { describe, expect, it } from 'vitest';
import { call, prisma, signup } from './helpers.js';

describe('leads CSV export', () => {
  it('exports only my leads, quotes cells and neutralises formulas', async () => {
    const a = await signup();
    const b = await signup();
    await prisma.lead.create({
      data: { userId: a.userId, name: '=HYPERLINK("x")', phone: '+91 98', notes: 'line1\nline2, "q"' },
    });
    await prisma.lead.create({ data: { userId: b.userId, name: 'Other tenant' } });
    const res = await call(a, 'GET', '/api/leads.csv');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.body).toContain('Created,Name,Phone,Email,Interest,Notes');
    expect(res.body).toContain(`"'=HYPERLINK(""x"")"`);
    expect(res.body).toContain(`'+91 98`);
    expect(res.body).toContain('"line1\nline2, ""q"""');
    expect(res.body).not.toContain('Other tenant');
  });
});
