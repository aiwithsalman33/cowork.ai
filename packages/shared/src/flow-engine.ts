/**
 * Pure flow engine: no I/O. Fallback handling follows wacrm's policy model
 * (Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/engine.ts, fallback.ts):
 * reprompt up to N times, then an exhaust action. The API persists the returned state and performs the actions;
 * the builder's test simulator runs the same code in the browser.
 */
import {
  ESCAPE_WORDS,
  FLOW_LIMITS,
  edgesOf,
  type FallbackPolicy,
  type FlowGraph,
  type FlowIssue,
  type FlowNode,
  type NodeConfig,
  type RunStatus,
  type TriggerConfig,
  type TriggerType,
} from './flows.js';
import { decideFallback, resolveFallback, type FallbackConfig } from './flow-fallback.js';

export type FlowAction =
  | { kind: 'text'; text: string }
  | { kind: 'buttons'; text: string; buttons: { id: string; title: string }[] }
  | {
      kind: 'list';
      text: string;
      button: string;
      rows: { id: string; title: string; description?: string }[];
    }
  | { kind: 'media'; mediaKind: 'image' | 'document' | 'video'; url: string; caption: string }
  | { kind: 'save_lead'; name: string | null; phone: string | null; email: string | null; notes: string }
  | { kind: 'tag'; mode: 'add' | 'remove'; tag: string };

export interface RunState {
  nodeKey: string | null;
  vars: Record<string, string>;
  repromptCount: number;
  /** set while paused on a wait node */
  resumeAt: string | null;
  /** set while waiting for the customer's answer */
  waiting: boolean;
}

export interface StepResult {
  state: RunState;
  status: RunStatus;
  actions: FlowAction[];
  /** the customer's message should also go to the AI (ai_agent node / fallback) */
  toAi: boolean;
  /** human_handoff: the owner should look at the conversation */
  handoff: boolean;
  endReason: string | null;
  /** the visited node keys, for the run timeline */
  visited: string[];
  /** the input was not understood */
  unmatched: boolean;
}

export interface Inbound {
  text: string;
  /** button / list row id when the channel sends one */
  replyId?: string | null;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const byKey = (g: FlowGraph, k: string | null) => (k ? g.nodes.find((n) => n.key === k) : undefined);

/* ---------------- triggers ---------------- */

export function matchesTrigger(
  flow: { triggerType: TriggerType; triggerConfig: TriggerConfig },
  input: { text: string; firstMessage: boolean },
): boolean {
  switch (flow.triggerType) {
    case 'ANY_MESSAGE':
      return true;
    case 'FIRST_MESSAGE':
      return input.firstMessage;
    case 'MANUAL':
      return false;
    case 'KEYWORD': {
      const cs = !!flow.triggerConfig.caseSensitive;
      const n = (x: string) => (cs ? x.trim().replace(/\s+/g, ' ') : norm(x));
      const t = n(input.text);
      return (flow.triggerConfig.keywords ?? []).some((k) => {
        const kw = n(k);
        if (!kw) return false;
        if (flow.triggerConfig.match === 'contains')
          return new RegExp(`(^|\\W)${escapeRe(kw)}(\\W|$)`).test(t);
        return t === kw;
      });
    }
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function escapeKind(text: string): 'stop' | 'menu' | 'human' | null {
  const t = norm(text);
  for (const [kind, words] of Object.entries(ESCAPE_WORDS))
    if ((words as readonly string[]).includes(t)) return kind as 'stop';
  return null;
}

/* ---------------- variables ---------------- */

/** {{name}} interpolation. Values are capped and stripped of template markers so they cannot inject more. */
export function interpolate(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_m, name: string) =>
      (vars[name] ?? '').replace(/\{\{|\}\}/g, '').slice(0, FLOW_LIMITS.varValue),
    )
    .slice(0, 4000);
}

/** True when `pattern` compiles and is short enough to be safe to run on a 500-char answer. */
export function safeRegex(pattern: string | undefined): RegExp | null {
  if (!pattern || pattern.length > FLOW_LIMITS.regex) return null;
  // reject nested quantifiers like (a+)+ that can backtrack badly
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) return null;
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}

export function validateAnswer(
  kind: NodeConfig<'ask_question'>['validation'],
  raw: string,
  regex?: string,
): string | null {
  const v = raw.trim().slice(0, FLOW_LIMITS.varValue);
  if (!v) return null;
  switch (kind) {
    case 'regex': {
      const re = safeRegex(regex);
      return re && re.test(v) ? v : null;
    }
    case 'number':
      return /^-?\d+([.,]\d+)?$/.test(v.replace(/[\s,](?=\d{3}\b)/g, '')) ? v : null;
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v.toLowerCase() : null;
    case 'phone': {
      const d = v.replace(/[\s()+-]/g, '');
      return /^\d{7,15}$/.test(d) ? d : null;
    }
    case 'date':
      return /\d/.test(v) && (!Number.isNaN(Date.parse(v)) || /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$/.test(v))
        ? v
        : null;
    default:
      return v;
  }
}

/** Reserved run variables the engine maintains (contact info, tags, the last reply). */
export const RESERVED_VARS = { lastReply: 'last_reply', tags: 'contact_tags' } as const;

function subjectValue(r: NodeConfig<'condition'>['rules'][number], vars: Record<string, string>): string {
  switch (r.subject ?? 'var') {
    case 'last_reply':
      return vars[RESERVED_VARS.lastReply] ?? '';
    case 'contact':
      return vars[r.variable === 'phone' ? 'phone' : 'name'] ?? '';
    case 'tag': {
      const tags = (vars[RESERVED_VARS.tags] ?? '').split(',').map(norm).filter(Boolean);
      return tags.includes(norm(r.variable)) ? norm(r.variable) : '';
    }
    default:
      return vars[r.variable] ?? '';
  }
}

function evalRule(r: NodeConfig<'condition'>['rules'][number], vars: Record<string, string>): boolean {
  const a = norm(subjectValue(r, vars));
  const b = norm(r.value);
  switch (r.op) {
    case 'exists':
      return !!a;
    case 'not_exists':
      return !a;
    case 'equals':
      return r.subject === 'tag' ? !!a : a === b;
    case 'not_equals':
      return a !== b;
    case 'contains':
      return !!b && a.includes(b);
    case 'gt':
    case 'lt': {
      const x = Number(a.replace(/,/g, ''));
      const y = Number(b.replace(/,/g, ''));
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      return r.op === 'gt' ? x > y : x < y;
    }
  }
}

/* ---------------- reply matching ---------------- */

type Choice = { id: string; title: string; next: string | null };

export function matchChoice(choices: Choice[], input: Inbound): Choice | null {
  if (input.replyId) {
    const byId = choices.find((c) => c.id === input.replyId);
    if (byId) return byId;
  }
  const t = norm(input.text);
  const n = Number(t.replace(/[.)]$/, ''));
  if (Number.isInteger(n) && n >= 1 && n <= choices.length) return choices[n - 1]!;
  return choices.find((c) => norm(c.title) === t) ?? null;
}

/* ---------------- running ---------------- */

export function initialState(graph: FlowGraph, vars: Record<string, string> = {}): RunState {
  const start = graph.nodes.find((n) => n.type === 'start');
  return { nodeKey: start?.key ?? null, vars, repromptCount: 0, resumeAt: null, waiting: false };
}

function emitPrompt(node: FlowNode, vars: Record<string, string>): FlowAction {
  if (node.type === 'send_buttons') {
    const c = node.config as NodeConfig<'send_buttons'>;
    return {
      kind: 'buttons',
      text: interpolate(c.text, vars),
      buttons: c.buttons.map(({ id, title }) => ({ id, title })),
    };
  }
  if (node.type === 'send_list') {
    const c = node.config as NodeConfig<'send_list'>;
    return {
      kind: 'list',
      text: interpolate(c.text, vars),
      button: c.button,
      rows: c.rows.map(({ id, title, description }) => ({
        id,
        title,
        ...(description ? { description } : {}),
      })),
    };
  }
  return { kind: 'text', text: interpolate((node.config as NodeConfig<'ask_question'>).text, vars) };
}

/**
 * Advances a run. With `input`, first consumes the answer for the node it is waiting on.
 * `now` decides when wait nodes resume.
 */
export function step(
  graph: FlowGraph,
  prev: RunState,
  input: Inbound | null,
  opts: { fallback: FallbackPolicy; fallbackConfig?: Partial<FallbackConfig>; now?: Date } = {
    fallback: 'reprompt',
  },
): StepResult {
  const now = opts.now ?? new Date();
  const state: RunState = { ...prev, vars: { ...prev.vars } };
  const actions: FlowAction[] = [];
  const visited: string[] = [];
  const done = (status: RunStatus, extra: Partial<StepResult> = {}): StepResult => ({
    state,
    status,
    actions,
    toAi: false,
    handoff: false,
    endReason: null,
    visited,
    unmatched: false,
    ...extra,
  });

  let cur = byKey(graph, state.nodeKey);
  if (!cur) return done('FAILED', { endReason: 'missing_node' });

  // 1) consume the answer
  if (state.waiting) {
    if (!input) return done('ACTIVE');
    state.vars[RESERVED_VARS.lastReply] = input.text.trim().slice(0, FLOW_LIMITS.varValue);
    let target: string | null | undefined;
    if (cur.type === 'send_buttons' || cur.type === 'send_list') {
      const c = cur.config as NodeConfig<'send_buttons'> & NodeConfig<'send_list'>;
      const choice = matchChoice((cur.type === 'send_buttons' ? c.buttons : c.rows) as Choice[], input);
      if (choice) {
        if (c.saveAs) state.vars[c.saveAs] = choice.title;
        state.vars.last_choice = choice.title;
        target = choice.next;
      }
    } else if (cur.type === 'ask_question') {
      const c = cur.config as NodeConfig<'ask_question'>;
      const v = validateAnswer(c.validation, input.text, c.regex);
      if (v !== null) {
        state.vars[c.saveAs] = v;
        target = c.next;
      }
    }
    if (target === undefined) {
      // not understood
      const cfg = resolveFallback(opts.fallback, opts.fallbackConfig);
      const decision = decideFallback(cfg, state.repromptCount + 1);
      const exhausted = opts.fallback === 'reprompt';
      switch (decision.type) {
        case 'ignore':
          return done('ACTIVE', { unmatched: true });
        case 'ai_agent':
          return done('AI_HANDOFF', {
            toAi: true,
            endReason: exhausted ? 'too_many_reprompts' : 'fallback_ai',
            unmatched: true,
          });
        case 'human_handoff':
          return done('HANDED_OFF', {
            handoff: true,
            endReason: exhausted ? 'too_many_reprompts' : 'fallback_human',
            unmatched: true,
          });
        case 'end':
          return done('COMPLETED', { endReason: 'too_many_reprompts', unmatched: true });
      }
      state.repromptCount++;
      if (cur.type === 'ask_question')
        actions.push({ kind: 'text', text: (cur.config as NodeConfig<'ask_question'>).retryText });
      actions.push(emitPrompt(cur, state.vars));
      return done('ACTIVE', { unmatched: true });
    }
    state.waiting = false;
    state.repromptCount = 0;
    if (!target) return done('COMPLETED', { endReason: 'unwired_choice' });
    cur = byKey(graph, target);
    if (!cur) return done('FAILED', { endReason: 'missing_node' });
  } else if (state.resumeAt) {
    if (new Date(state.resumeAt) > now) return done('ACTIVE');
    const c = cur.config as NodeConfig<'wait'>;
    state.resumeAt = null;
    if (!c.next) return done('COMPLETED', { endReason: 'end_of_flow' });
    cur = byKey(graph, c.next);
    if (!cur) return done('FAILED', { endReason: 'missing_node' });
  }

  // 2) auto-advance
  for (let i = 0; i < FLOW_LIMITS.maxAutoAdvance; i++) {
    state.nodeKey = cur.key;
    visited.push(cur.key);
    const c = cur.config as Record<string, unknown>;
    let nextKey: string | null = null;
    switch (cur.type) {
      case 'start':
        nextKey = (c.next as string | null) ?? null;
        break;
      case 'send_message':
        actions.push({ kind: 'text', text: interpolate(c.text as string, state.vars) });
        nextKey = (c.next as string | null) ?? null;
        break;
      case 'send_media': {
        const m = cur.config as NodeConfig<'send_media'>;
        actions.push({
          kind: 'media',
          mediaKind: m.kind,
          url: m.url,
          caption: interpolate(m.caption, state.vars),
        });
        nextKey = m.next;
        break;
      }
      case 'send_buttons':
      case 'send_list':
      case 'ask_question':
        actions.push(emitPrompt(cur, state.vars));
        state.waiting = true;
        return done('ACTIVE');
      case 'condition': {
        const cc = cur.config as NodeConfig<'condition'>;
        const hit = cc.rules.find((r) => evalRule(r, state.vars));
        nextKey = hit ? hit.next : cc.elseNext;
        break;
      }
      case 'set_variable': {
        const sc = cur.config as NodeConfig<'set_variable'>;
        state.vars[sc.variable] = interpolate(sc.value, state.vars).slice(0, FLOW_LIMITS.varValue);
        nextKey = sc.next;
        break;
      }
      case 'save_lead': {
        const lc = cur.config as NodeConfig<'save_lead'>;
        const get = (v?: string) => (v ? (state.vars[v] ?? null) : null);
        actions.push({
          kind: 'save_lead',
          name: get(lc.nameVar),
          phone: get(lc.phoneVar),
          email: get(lc.emailVar),
          notes: interpolate(lc.notes, state.vars),
        });
        nextKey = lc.next;
        break;
      }
      case 'tag_contact': {
        const tc = cur.config as NodeConfig<'tag_contact'>;
        const tag = tc.tag.trim().slice(0, FLOW_LIMITS.tag);
        const tags = new Set(
          (state.vars[RESERVED_VARS.tags] ?? '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        );
        if (tc.mode === 'remove') {
          for (const t of [...tags]) if (norm(t) === norm(tag)) tags.delete(t);
        } else tags.add(tag);
        state.vars[RESERVED_VARS.tags] = [...tags].join(',').slice(0, FLOW_LIMITS.varValue);
        actions.push({ kind: 'tag', mode: tc.mode, tag });
        nextKey = tc.next;
        break;
      }
      case 'ai_agent':
        return done('AI_HANDOFF', { toAi: true, endReason: 'ai_agent_node' });
      case 'human_handoff': {
        const t = (c.text as string) ?? '';
        if (t) actions.push({ kind: 'text', text: interpolate(t, state.vars) });
        return done('HANDED_OFF', { handoff: true, endReason: 'human_handoff_node' });
      }
      case 'wait':
        state.resumeAt = new Date(now.getTime() + (c.minutes as number) * 60_000).toISOString();
        return done('ACTIVE');
      case 'end': {
        const t = (c.text as string) ?? '';
        if (t) actions.push({ kind: 'text', text: interpolate(t, state.vars) });
        return done('COMPLETED', { endReason: 'end_node' });
      }
    }
    if (!nextKey) return done('COMPLETED', { endReason: 'end_of_flow' });
    const nxt = byKey(graph, nextKey);
    if (!nxt) return done('FAILED', { endReason: 'missing_node' });
    cur = nxt;
  }
  return done('FAILED', { endReason: 'auto_advance_limit' });
}

/* ---------------- validation ---------------- */

const SUSPENDS = new Set([
  'send_buttons',
  'send_list',
  'ask_question',
  'wait',
  'ai_agent',
  'human_handoff',
  'end',
]);

export function validateFlow(graph: FlowGraph): FlowIssue[] {
  const issues: FlowIssue[] = [];
  const keys = new Map<string, FlowNode>();
  for (const n of graph.nodes) {
    if (keys.has(n.key))
      issues.push({ level: 'error', nodeKey: n.key, message: `Duplicate node key "${n.key}"` });
    keys.set(n.key, n);
  }
  const starts = graph.nodes.filter((n) => n.type === 'start');
  if (starts.length !== 1) issues.push({ level: 'error', message: 'A flow needs exactly one Start node' });

  for (const n of graph.nodes) {
    for (const e of edgesOf(n)) {
      if (e.target && !keys.has(e.target))
        issues.push({ level: 'error', nodeKey: n.key, message: `Points to a missing step "${e.target}"` });
      if (e.target === n.key && !SUSPENDS.has(n.type))
        issues.push({ level: 'error', nodeKey: n.key, message: 'A step cannot point to itself' });
      if (!e.target && (n.type === 'send_buttons' || n.type === 'send_list'))
        issues.push({ level: 'error', nodeKey: n.key, message: `"${e.label}" is not connected` });
    }
    if (n.type === 'start' && !(n.config as NodeConfig<'start'>).next)
      issues.push({ level: 'error', nodeKey: n.key, message: 'Start is not connected' });
    if (n.type === 'wait' && (n.config as NodeConfig<'wait'>).minutes > 23 * 60)
      issues.push({
        level: 'warning',
        nodeKey: n.key,
        message: 'Waits near 24 hours may fall outside WhatsApp’s 24-hour reply window',
      });
    if (n.type === 'send_buttons') {
      const titles = (n.config as NodeConfig<'send_buttons'>).buttons.map((b) => norm(b.title));
      if (new Set(titles).size !== titles.length)
        issues.push({ level: 'error', nodeKey: n.key, message: 'Button titles must be different' });
    }
    if (n.type === 'send_buttons' || n.type === 'send_list') {
      const ids = edgesOf(n).map((e) => e.handle);
      if (new Set(ids).size !== ids.length)
        issues.push({ level: 'error', nodeKey: n.key, message: 'Duplicate option ids' });
    }
  }

  // per-node rules (Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/validate.ts)
  const AUTO = new Set(['send_message', 'send_media', 'set_variable', 'save_lead', 'tag_contact', 'wait']);
  for (const n of graph.nodes) {
    const c = n.config as Record<string, unknown>;
    if (AUTO.has(n.type) && !c.next)
      issues.push({
        level: 'warning',
        nodeKey: n.key,
        message: 'Not connected: the flow ends after this step',
      });
    if (n.type === 'ask_question' && c.validation === 'regex' && !safeRegex(c.regex as string | undefined))
      issues.push({
        level: 'error',
        nodeKey: n.key,
        message: 'The pattern is missing, invalid or too complex',
      });
    if (n.type === 'condition')
      for (const [i, r] of (
        c.rules as { subject?: string; variable?: string; op: string; value?: string }[]
      ).entries()) {
        const subject = r.subject ?? 'var';
        if ((subject === 'var' || subject === 'tag') && !r.variable?.trim())
          issues.push({
            level: 'error',
            nodeKey: n.key,
            message: `Rule ${i + 1}: choose a ${subject === 'tag' ? 'tag' : 'variable'}`,
          });
        if (!['exists', 'not_exists'].includes(r.op) && subject !== 'tag' && !r.value?.trim())
          issues.push({ level: 'warning', nodeKey: n.key, message: `Rule ${i + 1}: the value is empty` });
      }
  }

  // unique question keys
  const saveAs = new Map<string, string>();
  for (const n of graph.nodes)
    if (n.type === 'ask_question') {
      const v = (n.config as NodeConfig<'ask_question'>).saveAs;
      if (saveAs.has(v))
        issues.push({
          level: 'error',
          nodeKey: n.key,
          message: `Variable "${v}" is already saved by another question`,
        });
      saveAs.set(v, n.key);
    }

  // reachability
  const start = starts[0];
  if (start) {
    const seen = new Set<string>([start.key]);
    const queue = [start.key];
    while (queue.length) {
      const n = keys.get(queue.shift()!);
      if (!n) continue;
      for (const e of edgesOf(n))
        if (e.target && keys.has(e.target) && !seen.has(e.target)) {
          seen.add(e.target);
          queue.push(e.target);
        }
    }
    for (const n of graph.nodes)
      if (!seen.has(n.key))
        issues.push({ level: 'warning', nodeKey: n.key, message: 'This step can never be reached' });

    // auto-advance cycles and chain length (edges between nodes that do not wait)
    const depth = new Map<string, number>();
    const onStack = new Set<string>();
    const cycleAt = new Set<string>();
    const longest = (k: string): number => {
      if (depth.has(k)) return depth.get(k)!;
      if (onStack.has(k)) {
        cycleAt.add(k);
        return 0;
      }
      const n = keys.get(k);
      if (!n || SUSPENDS.has(n.type)) return 1;
      onStack.add(k);
      let best = 0;
      for (const e of edgesOf(n))
        if (e.target && keys.has(e.target)) best = Math.max(best, longest(e.target));
      onStack.delete(k);
      depth.set(k, best + 1);
      return best + 1;
    };
    for (const n of graph.nodes) {
      const d = longest(n.key);
      if (d > FLOW_LIMITS.maxChain)
        issues.push({
          level: 'error',
          nodeKey: n.key,
          message: `More than ${FLOW_LIMITS.maxChain} steps in a row without waiting`,
        });
    }
    for (const k of cycleAt)
      issues.push({
        level: 'error',
        nodeKey: k,
        message: 'Loop without a question or wait: the flow would never stop',
      });
  }

  // dedupe identical messages
  const seenMsg = new Set<string>();
  return issues.filter((i) => {
    const id = `${i.level}|${i.nodeKey}|${i.message}`;
    if (seenMsg.has(id)) return false;
    seenMsg.add(id);
    return true;
  });
}

/** Flow-level checks on top of the graph (Adapted from wacrm validateFlowForActivation). */
export function validateFlowForActivation(
  meta: { name: string; triggerType: TriggerType; triggerConfig: TriggerConfig },
  graph: FlowGraph,
): FlowIssue[] {
  const issues: FlowIssue[] = [];
  if (!meta.name.trim()) issues.push({ level: 'error', message: 'Give the flow a name' });
  if (meta.triggerType === 'KEYWORD') {
    const kws = meta.triggerConfig.keywords ?? [];
    if (!kws.some((k) => k.trim()))
      issues.push({ level: 'error', message: 'Add at least one keyword, or choose another trigger' });
  }
  return [...issues, ...validateFlow(graph)];
}
