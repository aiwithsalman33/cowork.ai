/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/{edges,layout,fallback,timeout,validate}.test.ts,
 * rewritten for our FlowGraph format, plus tests for the nodes ported in v3.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FALLBACK,
  MAX_FLOW_TIMEOUT_HOURS,
  applyEdgeConnection,
  checkRunTimeout,
  decideFallback,
  deriveCanvasEdges,
  initialState,
  layoutPositions,
  matchesTrigger,
  outgoingSlots,
  resolveFallback,
  safeRegex,
  shouldAutoLayout,
  step,
  unlinkNodeReferences,
  validateAnswer,
  validateFlowForActivation,
  type FlowGraph,
  type FlowNode,
} from '@cowork/shared';

const at = (x = 0, y = 0) => ({ x, y });
const n = (key: string, type: FlowNode['type'], config: Record<string, unknown>, pos = at()): FlowNode =>
  ({ key, type, position: pos, config }) as FlowNode;
const g = (...nodes: FlowNode[]): FlowGraph => ({ nodes });

const BUTTONS = n('menu', 'send_buttons', {
  text: 'Pick',
  buttons: [
    { id: 'a', title: 'Prices', next: 'msg' },
    { id: 'b', title: 'Hours', next: 'ghost' },
    { id: 'c', title: 'Talk', next: null },
  ],
});
const COND = n('cond', 'condition', {
  rules: [{ subject: 'var', variable: 'x', op: 'equals', value: '1', next: 'msg' }],
  elseNext: 'end',
});
const LIST = n('list', 'send_list', {
  text: 'Choose',
  button: 'Menu',
  rows: [
    { id: 'r1', title: 'One', section: 'Cakes', next: 'msg' },
    { id: 'r2', title: 'Two', section: 'Cookies', next: 'end' },
  ],
});
const MSG = n('msg', 'send_message', { text: 'hi', next: 'end' });
const END = n('end', 'end', { text: '' });
const START = n('start', 'start', { next: 'menu' });

describe('edges (wacrm edges.test)', () => {
  it('derives labelled edges per slot and skips dangling / empty targets', () => {
    const edges = deriveCanvasEdges(g(START, BUTTONS, MSG, END, COND, LIST));
    const fromMenu = edges.filter((e) => e.source === 'menu');
    expect(fromMenu).toEqual([
      { id: 'menu|btn:a', source: 'menu', target: 'msg', sourceHandle: 'btn:a', label: 'Prices' },
    ]);
    expect(edges.filter((e) => e.source === 'cond').map((e) => e.sourceHandle)).toEqual(['rule:0', 'else']);
    expect(edges.filter((e) => e.source === 'list').map((e) => e.sourceHandle)).toEqual(['row:r1', 'row:r2']);
    expect(edges.filter((e) => e.source === 'end')).toEqual([]);
    expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);
  });

  it('outgoing slots: one per button/row/rule (+else), none for terminal nodes', () => {
    expect(outgoingSlots(MSG)).toEqual([{ id: 'next', label: '' }]);
    expect(outgoingSlots(BUTTONS).map((s) => s.label)).toEqual(['Prices', 'Hours', 'Talk']);
    expect(outgoingSlots(COND).map((s) => s.id)).toEqual(['rule:0', 'else']);
    expect(outgoingSlots(END)).toEqual([]);
    expect(outgoingSlots(n('h', 'human_handoff', { text: '' }))).toEqual([]);
    expect(outgoingSlots(n('t', 'tag_contact', { mode: 'add', tag: 'vip', next: null }))).toEqual([
      { id: 'next', label: '' },
    ]);
  });

  it('applyEdgeConnection patches only the matching slot', () => {
    const patched = applyEdgeConnection(BUTTONS, 'btn:c', 'end');
    expect((patched.config as { buttons: { next: string | null }[] }).buttons.map((b) => b.next)).toEqual([
      'msg',
      'ghost',
      'end',
    ]);
    expect(applyEdgeConnection(COND, 'else', 'msg').config).toMatchObject({ elseNext: 'msg' });
    expect(applyEdgeConnection(LIST, 'row:r2', null).config).toMatchObject({
      rows: [{ next: 'msg' }, { next: null }],
    });
  });

  it('unlinkNodeReferences clears every pointer to a deleted node and keeps untouched nodes by identity', () => {
    const nodes = [START, BUTTONS, MSG, END, COND];
    const out = unlinkNodeReferences(nodes, 'msg');
    expect((out[1]!.config as { buttons: { next: string | null }[] }).buttons[0]!.next).toBeNull();
    expect((out[4]!.config as { rules: { next: string | null }[] }).rules[0]!.next).toBeNull();
    expect(out[0]).toBe(START);
    expect(out[3]).toBe(END);
  });
});

describe('layout (wacrm layout.test)', () => {
  it('auto-layout only when every node sits at the origin', () => {
    expect(shouldAutoLayout(g())).toBe(false);
    expect(shouldAutoLayout(g(START, MSG))).toBe(true);
    expect(shouldAutoLayout(g(START, n('m', 'send_message', { text: 'x', next: null }, at(5, 0))))).toBe(
      false,
    );
  });

  it('lays a chain top-to-bottom and spreads branches on the same rank', () => {
    const graph = g(START, BUTTONS, MSG, END, n('x', 'end', {}));
    (graph.nodes[1]!.config as { buttons: { next: string | null }[] }).buttons[1]!.next = 'x';
    const pos = layoutPositions(graph);
    expect(pos.size).toBe(5);
    expect(pos.get('start')!.y).toBeLessThan(pos.get('menu')!.y);
    expect(pos.get('menu')!.y).toBeLessThan(pos.get('msg')!.y);
    expect(pos.get('msg')!.y).toBe(pos.get('x')!.y);
    expect(pos.get('msg')!.x).not.toBe(pos.get('x')!.x);
  });

  it('respects custom node widths', () => {
    const graph = g(START, n('menu', 'send_message', { text: 'x', next: null }));
    const narrow = layoutPositions(graph, { start: { width: 100, height: 80 } });
    const wide = layoutPositions(graph, { start: { width: 600, height: 80 } });
    expect(narrow.get('start')!.x).not.toBe(wide.get('start')!.x);
  });
});

describe('fallback and timeout (wacrm fallback.test / timeout.test)', () => {
  it('resolves defaults and rejects invalid values', () => {
    expect(resolveFallback(undefined)).toEqual(DEFAULT_FALLBACK);
    expect(resolveFallback('nope', null)).toEqual(DEFAULT_FALLBACK);
    expect(resolveFallback('human_handoff', { maxReprompts: -1, timeoutHours: 0, onExhaust: 'x' })).toEqual({
      ...DEFAULT_FALLBACK,
      onUnknown: 'human_handoff',
    });
    expect(resolveFallback('reprompt', { maxReprompts: 2.7 }).maxReprompts).toBe(2);
    expect(resolveFallback('reprompt', { timeoutHours: 500 }).timeoutHours).toBe(MAX_FLOW_TIMEOUT_HOURS);
  });

  it('reprompts up to the max, then applies the exhaust action', () => {
    const cfg = resolveFallback('reprompt', { maxReprompts: 2, onExhaust: 'end' });
    expect(decideFallback(cfg, 1)).toEqual({ type: 'reprompt' });
    expect(decideFallback(cfg, 2)).toEqual({ type: 'reprompt' });
    expect(decideFallback(cfg, 3)).toEqual({ type: 'end' });
    expect(decideFallback(resolveFallback('reprompt', { maxReprompts: 0 }), 1)).toEqual({ type: 'ai_agent' });
    expect(decideFallback(resolveFallback('ignore'), 9)).toEqual({ type: 'ignore' });
    expect(decideFallback(resolveFallback('human_handoff'), 1)).toEqual({ type: 'human_handoff' });
  });

  it('engine honours maxReprompts and onExhaust', () => {
    const graph = g(START, BUTTONS, MSG, END);
    const waiting = step(graph, initialState(graph), null, { fallback: 'reprompt' }).state;
    const r = step(
      graph,
      waiting,
      { text: '??' },
      { fallback: 'reprompt', fallbackConfig: { maxReprompts: 0, onExhaust: 'human_handoff' } },
    );
    expect(r).toMatchObject({ status: 'HANDED_OFF', handoff: true, endReason: 'too_many_reprompts' });
  });

  it('times out by the flow policy and never on a bad timestamp', () => {
    const now = new Date('2026-01-02T00:00:00Z');
    expect(checkRunTimeout('2026-01-01T00:00:00Z', resolveFallback('reprompt'), now).timedOut).toBe(true);
    expect(
      checkRunTimeout('2026-01-01T00:00:00Z', resolveFallback('reprompt', { timeoutHours: 48 }), now)
        .timedOut,
    ).toBe(false);
    expect(checkRunTimeout('garbage', resolveFallback('reprompt'), now).timedOut).toBe(false);
  });
});

describe('validation (wacrm validate.test)', () => {
  const meta = {
    name: 'Menu',
    triggerType: 'FIRST_MESSAGE' as const,
    triggerConfig: { keywords: [], match: 'exact' as const },
  };

  it('flow-level: name and keywords', () => {
    const ok = g(START, n('menu', 'end', { text: '' }));
    expect(validateFlowForActivation(meta, ok).filter((i) => i.level === 'error')).toEqual([]);
    expect(validateFlowForActivation({ ...meta, name: '  ' }, ok).some((i) => /name/.test(i.message))).toBe(
      true,
    );
    expect(
      validateFlowForActivation(
        { ...meta, triggerType: 'KEYWORD', triggerConfig: { keywords: [' '], match: 'exact' } },
        ok,
      ).some((i) => /keyword/.test(i.message)),
    ).toBe(true);
  });

  it('nodes: unconnected auto-advance steps warn, bad regex and empty condition subjects error', () => {
    const graph = g(
      START,
      n('menu', 'send_message', { text: 'x', next: 'q' }),
      n('q', 'ask_question', {
        text: 'Code?',
        saveAs: 'code',
        validation: 'regex',
        regex: '(a+)+$',
        retryText: '',
        next: 'c',
      }),
      n('c', 'condition', {
        rules: [{ subject: 'tag', variable: '', op: 'equals', value: '', next: null }],
        elseNext: 't',
      }),
      n('t', 'tag_contact', { mode: 'add', tag: 'vip', next: null }),
    );
    const issues = validateFlowForActivation(meta, graph);
    expect(issues.find((i) => i.nodeKey === 't')?.level).toBe('warning');
    expect(issues.find((i) => i.nodeKey === 'q')).toMatchObject({ level: 'error' });
    expect(issues.find((i) => i.nodeKey === 'c' && /choose a tag/.test(i.message))?.level).toBe('error');
  });
});

describe('v3 node features', () => {
  it('Tag contact adds/removes tags and conditions can test them', () => {
    const graph = g(
      n('start', 'start', { next: 't1' }),
      n('t1', 'tag_contact', { mode: 'add', tag: 'VIP', next: 't2' }),
      n('t2', 'tag_contact', { mode: 'remove', tag: 'cold', next: 'c' }),
      n('c', 'condition', {
        rules: [{ subject: 'tag', variable: 'vip', op: 'equals', value: '', next: 'yes' }],
        elseNext: 'no',
      }),
      n('yes', 'end', { text: 'tagged' }),
      n('no', 'end', { text: 'not tagged' }),
    );
    const r = step(graph, initialState(graph, { contact_tags: 'cold,new' }), null, { fallback: 'reprompt' });
    expect(r.actions).toEqual([
      { kind: 'tag', mode: 'add', tag: 'VIP' },
      { kind: 'tag', mode: 'remove', tag: 'cold' },
      { kind: 'text', text: 'tagged' },
    ]);
    expect(r.state.vars.contact_tags).toBe('new,VIP');
  });

  it('conditions on the last reply and contact fields', () => {
    const graph = g(
      n('start', 'start', { next: 'q' }),
      n('q', 'ask_question', {
        text: 'Anything else?',
        saveAs: 'more',
        validation: 'any',
        retryText: '',
        next: 'c',
      }),
      n('c', 'condition', {
        rules: [
          { subject: 'last_reply', variable: '', op: 'contains', value: 'refund', next: 'r' },
          { subject: 'contact', variable: 'name', op: 'equals', value: 'asha', next: 'a' },
        ],
        elseNext: 'e',
      }),
      n('r', 'end', { text: 'refund path' }),
      n('a', 'end', { text: 'hi asha' }),
      n('e', 'end', { text: 'else' }),
    );
    const w = step(graph, initialState(graph, { name: 'Asha' }), null, { fallback: 'reprompt' }).state;
    expect(step(graph, w, { text: 'I want a REFUND' }, { fallback: 'reprompt' }).actions.at(-1)).toEqual({
      kind: 'text',
      text: 'refund path',
    });
    expect(step(graph, w, { text: 'no thanks' }, { fallback: 'reprompt' }).actions.at(-1)).toEqual({
      kind: 'text',
      text: 'hi asha',
    });
  });

  it('regex answers, and unsafe patterns are refused', () => {
    expect(validateAnswer('regex', 'PIN-1234', '^PIN-\\d{4}$')).toBe('PIN-1234');
    expect(validateAnswer('regex', 'PIN-12', '^PIN-\\d{4}$')).toBeNull();
    expect(safeRegex('(a+)+$')).toBeNull();
    expect(safeRegex('[unclosed')).toBeNull();
    expect(safeRegex('x'.repeat(201))).toBeNull();
  });

  it('case-sensitive keywords', () => {
    const f = {
      triggerType: 'KEYWORD' as const,
      triggerConfig: { keywords: ['SALE'], match: 'exact' as const, caseSensitive: true },
    };
    expect(matchesTrigger(f, { text: 'SALE', firstMessage: false })).toBe(true);
    expect(matchesTrigger(f, { text: 'sale', firstMessage: false })).toBe(false);
    expect(
      matchesTrigger(
        { ...f, triggerConfig: { ...f.triggerConfig, caseSensitive: false } },
        { text: 'sale', firstMessage: false },
      ),
    ).toBe(true);
  });
});
