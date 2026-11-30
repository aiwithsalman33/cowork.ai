import { describe, expect, it } from 'vitest';
import {
  FLOW_TEMPLATES,
  edgesOf,
  escapeKind,
  flowGraphSchema,
  initialState,
  interpolate,
  matchChoice,
  matchesTrigger,
  setEdge,
  step,
  validateAnswer,
  validateFlow,
  type FlowGraph,
  type FlowNode,
} from '@cowork/shared';

const p = { x: 0, y: 0 };
const g = (nodes: Omit<FlowNode, 'position'>[]): FlowGraph => ({
  nodes: nodes.map((n) => ({ position: p, ...n }) as FlowNode),
});

const MENU = g([
  { key: 'start', type: 'start', config: { next: 'hi' } },
  { key: 'hi', type: 'send_message', config: { text: 'Hello {{name}}!', next: 'menu' } },
  {
    key: 'menu',
    type: 'send_buttons',
    config: {
      text: 'Pick one',
      buttons: [
        { id: 'a', title: 'Prices', next: 'ask' },
        { id: 'b', title: 'Talk', next: 'ai' },
      ],
      saveAs: 'choice',
    },
  },
  {
    key: 'ask',
    type: 'ask_question',
    config: {
      text: 'Your email?',
      saveAs: 'email',
      validation: 'email',
      retryText: 'Bad email',
      next: 'check',
    },
  },
  {
    key: 'check',
    type: 'condition',
    config: {
      rules: [{ subject: 'var', variable: 'email', op: 'contains', value: '@vip.com', next: 'vip' }],
      elseNext: 'lead',
    },
  },
  { key: 'vip', type: 'set_variable', config: { variable: 'tier', value: 'vip-{{choice}}', next: 'lead' } },
  { key: 'lead', type: 'save_lead', config: { emailVar: 'email', notes: 'tier {{tier}}', next: 'bye' } },
  { key: 'bye', type: 'end', config: { text: 'Thanks!' } },
  { key: 'ai', type: 'ai_agent', config: { note: '' } },
]);

describe('flow engine', () => {
  it('auto-advances to the first question and suspends', () => {
    const r = step(MENU, initialState(MENU, { name: 'Asha' }), null, { fallback: 'reprompt' });
    expect(r.status).toBe('ACTIVE');
    expect(r.state.waiting).toBe(true);
    expect(r.state.nodeKey).toBe('menu');
    expect(r.actions.map((a) => a.kind)).toEqual(['text', 'buttons']);
    expect(r.actions[0]).toEqual({ kind: 'text', text: 'Hello Asha!' });
    expect(r.visited).toEqual(['start', 'hi', 'menu']);
  });

  it('matches replies by id, number and title; runs conditions, variables and leads', () => {
    let r = step(MENU, initialState(MENU), null, { fallback: 'reprompt' });
    r = step(MENU, r.state, { text: 'whatever', replyId: 'a' }, { fallback: 'reprompt' });
    expect(r.state.vars.choice).toBe('Prices');
    expect(r.state.nodeKey).toBe('ask');
    // invalid email -> retry text + question again
    r = step(MENU, r.state, { text: 'nope' }, { fallback: 'reprompt' });
    expect(r.unmatched).toBe(true);
    expect(r.actions.map((a) => (a.kind === 'text' ? a.text : a.kind))).toEqual(['Bad email', 'Your email?']);
    r = step(MENU, r.state, { text: 'Me@VIP.com' }, { fallback: 'reprompt' });
    expect(r.status).toBe('COMPLETED');
    expect(r.state.vars.tier).toBe('vip-Prices');
    expect(r.actions[0]).toEqual({
      kind: 'save_lead',
      name: null,
      phone: null,
      email: 'me@vip.com',
      notes: 'tier vip-Prices',
    });
    expect(r.actions.at(-1)).toEqual({ kind: 'text', text: 'Thanks!' });

    expect(
      matchChoice(
        [
          { id: 'x', title: 'Prices', next: null },
          { id: 'y', title: 'Talk', next: null },
        ],
        { text: '2' },
      )?.id,
    ).toBe('y');
    expect(matchChoice([{ id: 'x', title: 'Prices', next: null }], { text: '  PRICES ' })?.id).toBe('x');
    expect(matchChoice([{ id: 'x', title: 'Prices', next: null }], { text: '5' })).toBeNull();
  });

  it('applies the fallback policies after unmatched replies', () => {
    const waiting = step(MENU, initialState(MENU), null, { fallback: 'reprompt' }).state;
    let r = step(MENU, waiting, { text: 'huh' }, { fallback: 'reprompt' });
    r = step(MENU, r.state, { text: 'huh' }, { fallback: 'reprompt' });
    expect(r.status).toBe('ACTIVE');
    r = step(MENU, r.state, { text: 'huh' }, { fallback: 'reprompt' });
    expect(r).toMatchObject({ status: 'AI_HANDOFF', toAi: true, endReason: 'too_many_reprompts' });
    expect(step(MENU, waiting, { text: 'huh' }, { fallback: 'ai_agent' })).toMatchObject({
      status: 'AI_HANDOFF',
      toAi: true,
    });
    expect(step(MENU, waiting, { text: 'huh' }, { fallback: 'human_handoff' })).toMatchObject({
      status: 'HANDED_OFF',
      handoff: true,
    });
    const ign = step(MENU, waiting, { text: 'huh' }, { fallback: 'ignore' });
    expect(ign).toMatchObject({ status: 'ACTIVE', actions: [] });
  });

  it('hands to the AI at an ai_agent node', () => {
    const w = step(MENU, initialState(MENU), null, { fallback: 'reprompt' }).state;
    expect(step(MENU, w, { text: 'Talk' }, { fallback: 'reprompt' })).toMatchObject({
      status: 'AI_HANDOFF',
      toAi: true,
    });
  });

  it('wait nodes resume only when due', () => {
    const graph = g([
      { key: 'start', type: 'start', config: { next: 'w' } },
      { key: 'w', type: 'wait', config: { minutes: 10, next: 'm' } },
      { key: 'm', type: 'send_message', config: { text: 'Later', next: null } },
    ]);
    const t0 = new Date('2026-01-01T10:00:00Z');
    const r = step(graph, initialState(graph), null, { fallback: 'reprompt', now: t0 });
    expect(r.state.resumeAt).toBe('2026-01-01T10:10:00.000Z');
    expect(
      step(graph, r.state, null, { fallback: 'reprompt', now: new Date('2026-01-01T10:05:00Z') }).actions,
    ).toEqual([]);
    const later = step(graph, r.state, null, { fallback: 'reprompt', now: new Date('2026-01-01T10:11:00Z') });
    expect(later).toMatchObject({ status: 'COMPLETED', actions: [{ kind: 'text', text: 'Later' }] });
  });

  it('stops runaway auto-advance loops', () => {
    const graph = g([
      { key: 'start', type: 'start', config: { next: 'a' } },
      { key: 'a', type: 'set_variable', config: { variable: 'x', value: '1', next: 'b' } },
      { key: 'b', type: 'set_variable', config: { variable: 'y', value: '1', next: 'a' } },
    ]);
    const r = step(graph, initialState(graph), null, { fallback: 'reprompt' });
    expect(r).toMatchObject({ status: 'FAILED', endReason: 'auto_advance_limit' });
    expect(validateFlow(graph).some((i) => /Loop/.test(i.message))).toBe(true);
  });

  it('interpolates safely and caps values', () => {
    expect(interpolate('Hi {{name}}', { name: '{{secret}}x' })).toBe('Hi secretx');
    expect(interpolate('{{a}}', { a: 'z'.repeat(900) })).toHaveLength(500);
    expect(interpolate('{{missing}}!', {})).toBe('!');
  });

  it('validates answers and triggers, and knows escape words', () => {
    expect(validateAnswer('phone', '+91 98765-43210')).toBe('919876543210');
    expect(validateAnswer('phone', 'abc')).toBeNull();
    expect(validateAnswer('number', '1,200')).toBe('1,200');
    expect(validateAnswer('date', '12/12')).toBe('12/12');
    expect(validateAnswer('email', 'x@y')).toBeNull();
    const kw = {
      triggerType: 'KEYWORD' as const,
      triggerConfig: { keywords: ['price list'], match: 'contains' as const },
    };
    expect(matchesTrigger(kw, { text: 'send me the Price List please', firstMessage: false })).toBe(true);
    expect(matchesTrigger(kw, { text: 'pricelist', firstMessage: false })).toBe(false);
    expect(
      matchesTrigger(
        { ...kw, triggerConfig: { keywords: ['hi'], match: 'exact' } },
        { text: 'hi there', firstMessage: false },
      ),
    ).toBe(false);
    expect(
      matchesTrigger(
        { triggerType: 'FIRST_MESSAGE', triggerConfig: kw.triggerConfig },
        { text: 'x', firstMessage: true },
      ),
    ).toBe(true);
    expect(
      matchesTrigger(
        { triggerType: 'MANUAL', triggerConfig: kw.triggerConfig },
        { text: 'x', firstMessage: true },
      ),
    ).toBe(false);
    expect(escapeKind(' STOP ')).toBe('stop');
    expect(escapeKind('human')).toBe('human');
    expect(escapeKind('menu')).toBe('menu');
    expect(escapeKind('stop please')).toBeNull();
  });
});

describe('flow validation and edges', () => {
  it('accepts all built-in templates without errors', () => {
    for (const t of FLOW_TEMPLATES) {
      const parsed = flowGraphSchema.parse(t.graph);
      expect(
        validateFlow(parsed).filter((i) => i.level === 'error'),
        t.id,
      ).toEqual([]);
    }
  });

  it('reports missing start, dangling and unwired edges, unreachable nodes, duplicate keys and question vars', () => {
    const bad = g([
      {
        key: 'm',
        type: 'send_buttons',
        config: {
          text: 'x',
          buttons: [
            { id: 'a', title: 'A', next: null },
            { id: 'b', title: 'A', next: 'ghost' },
          ],
        },
      },
      {
        key: 'q1',
        type: 'ask_question',
        config: { text: 'q', saveAs: 'v', validation: 'any', retryText: '', next: null },
      },
      {
        key: 'q2',
        type: 'ask_question',
        config: { text: 'q', saveAs: 'v', validation: 'any', retryText: '', next: null },
      },
      { key: 'q2', type: 'end', config: { text: '' } },
    ]);
    const msgs = validateFlow(bad)
      .map((i) => i.message)
      .join('\n');
    expect(msgs).toMatch(/exactly one Start/);
    expect(msgs).toMatch(/missing step "ghost"/);
    expect(msgs).toMatch(/"A" is not connected/);
    expect(msgs).toMatch(/Button titles must be different/);
    expect(msgs).toMatch(/already saved by another question/);
    expect(msgs).toMatch(/Duplicate node key/);

    const unreachable = g([
      { key: 'start', type: 'start', config: { next: 'e' } },
      { key: 'e', type: 'end', config: { text: '' } },
      { key: 'lost', type: 'end', config: { text: '' } },
      { key: 'w', type: 'wait', config: { minutes: 1400, next: 'e' } },
    ]);
    const issues = validateFlow(unreachable);
    expect(issues.find((i) => i.nodeKey === 'lost')?.level).toBe('warning');
    expect(issues.some((i) => /24-hour/.test(i.message))).toBe(true);
  });

  it('flags chains longer than 24 auto-advancing steps', () => {
    const nodes: Omit<FlowNode, 'position'>[] = [{ key: 'start', type: 'start', config: { next: 's0' } }];
    for (let i = 0; i < 26; i++)
      nodes.push({
        key: `s${i}`,
        type: 'set_variable',
        config: { variable: 'x', value: String(i), next: i < 25 ? `s${i + 1}` : null },
      });
    expect(validateFlow(g(nodes)).some((i) => /without waiting/.test(i.message))).toBe(true);
  });

  it('enforces channel limits in the schema', () => {
    const long = {
      key: 'b',
      type: 'send_buttons',
      position: p,
      config: { text: 'x', buttons: [{ id: 'a', title: 'x'.repeat(21), next: null }] },
    };
    expect(flowGraphSchema.safeParse({ nodes: [long] }).success).toBe(false);
    const four = {
      ...long,
      config: { text: 'x', buttons: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: id, next: null })) },
    };
    expect(flowGraphSchema.safeParse({ nodes: [four] }).success).toBe(false);
    const media = { key: 'm', type: 'send_media', position: p, config: { url: 'http://x.com/a.jpg' } };
    expect(flowGraphSchema.safeParse({ nodes: [media] }).success).toBe(false);
  });

  it('lists and rewires edges by handle', () => {
    const menu = MENU.nodes.find((n) => n.key === 'menu')!;
    expect(edgesOf(menu).map((e) => e.handle)).toEqual(['btn:a', 'btn:b']);
    const re = setEdge(menu, 'btn:b', 'bye');
    expect(edgesOf(re)[1]!.target).toBe('bye');
    expect(edgesOf(menu)[1]!.target).toBe('ai'); // original untouched
    const cond = MENU.nodes.find((n) => n.key === 'check')!;
    expect(edgesOf(setEdge(cond, 'else', null)).at(-1)!.target).toBeNull();
  });
});
