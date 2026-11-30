import { z } from 'zod';

/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): node set (set_tag -> tag_contact, list
 * sections, header/footer text, regex validation, condition subjects), the edge helpers
 * (deriveCanvasEdges / outgoingSlots / applyEdgeConnection / unlinkNodeReferences) and the
 * node categories. Data stays in our existing stored format.
 *
 * Flow graph shared by the API engine, the validator and the canvas builder.
 * Edges live inside node configs (`next`, button/row `next`, condition rules) and point at
 * stable node keys, so a graph is just a list of nodes.
 */

export const NODE_TYPES = [
  'start',
  'send_message',
  'send_buttons',
  'send_list',
  'send_media',
  'ask_question',
  'condition',
  'set_variable',
  'save_lead',
  'tag_contact',
  'ai_agent',
  'human_handoff',
  'wait',
  'end',
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export const TRIGGER_TYPES = ['KEYWORD', 'FIRST_MESSAGE', 'MANUAL', 'ANY_MESSAGE'] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];
export const FALLBACK_POLICIES = ['reprompt', 'ai_agent', 'human_handoff', 'ignore'] as const;
export type FallbackPolicy = (typeof FALLBACK_POLICIES)[number];

export const RUN_STATUSES = [
  'ACTIVE',
  'COMPLETED',
  'HANDED_OFF',
  'AI_HANDOFF',
  'TIMED_OUT',
  'PAUSED_BY_OWNER',
  'CANCELLED',
  'FAILED',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** Channel limits (the strictest of WhatsApp Cloud / Telegram). */
export const FLOW_LIMITS = {
  text: 1024,
  buttonTitle: 20,
  buttons: 3,
  listRows: 10,
  rowTitle: 24,
  rowDescription: 72,
  listButton: 20,
  maxAutoAdvance: 25,
  maxChain: 24,
  maxNodes: 100,
  varValue: 500,
  waitMinMinutes: 1,
  waitMaxMinutes: 24 * 60,
  repromptMax: 2,
  headerText: 60,
  footerText: 60,
  tag: 40,
  regex: 200,
} as const;

const key = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Use letters, numbers, _ or -');
const next = key.nullable().default(null);
const varName = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Variable names use letters, numbers and _');
const text = z.string().max(FLOW_LIMITS.text);

export const nodeConfigSchemas = {
  start: z.object({ next }),
  send_message: z.object({ text: text.min(1), next }),
  send_buttons: z.object({
    text: text.min(1),
    headerText: z.string().max(FLOW_LIMITS.headerText).optional(),
    footerText: z.string().max(FLOW_LIMITS.footerText).optional(),
    buttons: z
      .array(z.object({ id: key, title: z.string().trim().min(1).max(FLOW_LIMITS.buttonTitle), next }))
      .min(1)
      .max(FLOW_LIMITS.buttons),
    saveAs: varName.optional(),
  }),
  send_list: z.object({
    text: text.min(1),
    button: z.string().trim().min(1).max(FLOW_LIMITS.listButton).default('Choose'),
    headerText: z.string().max(FLOW_LIMITS.headerText).optional(),
    footerText: z.string().max(FLOW_LIMITS.footerText).optional(),
    rows: z
      .array(
        z.object({
          id: key,
          title: z.string().trim().min(1).max(FLOW_LIMITS.rowTitle),
          description: z.string().trim().max(FLOW_LIMITS.rowDescription).optional(),
          /** list section title (rows with the same section are grouped) */
          section: z.string().trim().max(FLOW_LIMITS.rowTitle).optional(),
          next,
        }),
      )
      .min(1)
      .max(FLOW_LIMITS.listRows),
    saveAs: varName.optional(),
  }),
  send_media: z.object({
    kind: z.enum(['image', 'document', 'video']).default('image'),
    url: z
      .string()
      .trim()
      .url()
      .max(1000)
      .refine((u) => u.startsWith('https://'), 'Use a public https:// link'),
    caption: z.string().max(FLOW_LIMITS.text).default(''),
    next,
  }),
  ask_question: z.object({
    text: text.min(1),
    saveAs: varName,
    validation: z.enum(['any', 'number', 'email', 'phone', 'date', 'regex']).default('any'),
    /** used when validation is "regex" */
    regex: z.string().max(FLOW_LIMITS.regex).optional(),
    retryText: z.string().max(FLOW_LIMITS.text).default("Sorry, I didn't get that. Please try again."),
    next,
  }),
  condition: z.object({
    rules: z
      .array(
        z.object({
          /** what to test: a flow variable, a contact field, the last reply, or a contact tag */
          subject: z.enum(['var', 'contact', 'last_reply', 'tag']).default('var'),
          /** variable name, or contact field name/phone, or tag; ignored for last_reply */
          variable: z.string().trim().max(40).default(''),
          op: z.enum(['equals', 'not_equals', 'contains', 'gt', 'lt', 'exists', 'not_exists']),
          value: z.string().max(200).default(''),
          next,
        }),
      )
      .min(1)
      .max(10),
    elseNext: next,
  }),
  set_variable: z.object({ variable: varName, value: z.string().max(FLOW_LIMITS.varValue), next }),
  save_lead: z.object({
    nameVar: varName.optional(),
    phoneVar: varName.optional(),
    emailVar: varName.optional(),
    notes: z.string().max(500).default(''),
    next,
  }),
  tag_contact: z.object({
    mode: z.enum(['add', 'remove']).default('add'),
    tag: z.string().trim().min(1).max(FLOW_LIMITS.tag),
    next,
  }),
  ai_agent: z.object({ note: z.string().max(500).default('') }),
  human_handoff: z.object({
    text: z.string().max(FLOW_LIMITS.text).default('Connecting you with our team.'),
  }),
  wait: z.object({
    minutes: z.number().int().min(FLOW_LIMITS.waitMinMinutes).max(FLOW_LIMITS.waitMaxMinutes),
    next,
  }),
  end: z.object({ text: z.string().max(FLOW_LIMITS.text).default('') }),
} satisfies Record<NodeType, z.ZodTypeAny>;

export type NodeConfig<T extends NodeType = NodeType> = z.infer<(typeof nodeConfigSchemas)[T]>;

export interface FlowNode<T extends NodeType = NodeType> {
  key: string;
  type: T;
  position: { x: number; y: number };
  config: NodeConfig<T>;
}

export interface FlowGraph {
  nodes: FlowNode[];
}

const nodeSchema = z
  .object({
    key,
    type: z.enum(NODE_TYPES),
    position: z.object({ x: z.number().finite(), y: z.number().finite() }),
    config: z.record(z.string(), z.unknown()),
  })
  .superRefine((n, ctx) => {
    const r = nodeConfigSchemas[n.type].safeParse(n.config);
    if (!r.success)
      for (const issue of r.error.issues)
        ctx.addIssue({ code: 'custom', path: ['config', ...issue.path], message: issue.message });
  })
  .transform((n) => ({ ...n, config: nodeConfigSchemas[n.type].parse(n.config) }) as FlowNode);

export const flowGraphSchema = z.object({
  nodes: z.array(nodeSchema).max(FLOW_LIMITS.maxNodes),
});

const triggerConfigSchema = z.object({
  keywords: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
  match: z.enum(['exact', 'contains']).default('exact'),
  caseSensitive: z.boolean().default(false),
});
/** input type: caseSensitive may be missing in flows saved before v3 */
export type TriggerConfig = z.input<typeof triggerConfigSchema>;

export const flowCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).default(''),
  template: z.string().max(40).optional(),
});

export const flowUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  triggerType: z.enum(TRIGGER_TYPES).optional(),
  triggerConfig: triggerConfigSchema.optional(),
  fallbackPolicy: z.enum(FALLBACK_POLICIES).optional(),
  fallbackConfig: z
    .object({
      maxReprompts: z.number().int().min(0).max(5),
      onExhaust: z.enum(['ai_agent', 'human_handoff', 'end']),
      timeoutHours: z.number().int().min(1).max(72),
    })
    .partial()
    .optional(),
  draft: flowGraphSchema.optional(),
});

export const flowPatchSchema = z.object({
  enabled: z.boolean().optional(),
  priority: z.number().int().min(0).max(1000).optional(),
  channelIds: z.array(z.string().max(40)).max(20).optional(),
});

export const flowStartSchema = z.object({ flowId: z.string().max(40) });

/** Words that always leave a running flow. */
export const ESCAPE_WORDS = {
  stop: ['stop', 'cancel', 'exit', 'quit'],
  menu: ['menu', 'restart', 'start over'],
  human: ['agent', 'human', 'person', 'support'],
} as const;

export interface FlowIssue {
  level: 'error' | 'warning';
  nodeKey?: string;
  message: string;
}

/** Every outgoing edge of a node, with a label for the builder. */
export function edgesOf(node: FlowNode): { handle: string; label: string; target: string | null }[] {
  const c = node.config as Record<string, unknown>;
  switch (node.type) {
    case 'send_buttons':
      return (c.buttons as { id: string; title: string; next: string | null }[]).map((b) => ({
        handle: `btn:${b.id}`,
        label: b.title,
        target: b.next,
      }));
    case 'send_list':
      return (c.rows as { id: string; title: string; next: string | null }[]).map((r) => ({
        handle: `row:${r.id}`,
        label: r.title,
        target: r.next,
      }));
    case 'condition':
      return [
        ...(c.rules as { variable: string; op: string; value: string; next: string | null }[]).map(
          (r, i) => ({
            handle: `rule:${i}`,
            label: `${r.variable} ${r.op} ${r.value}`.trim(),
            target: r.next,
          }),
        ),
        { handle: 'else', label: 'Else', target: (c.elseNext as string | null) ?? null },
      ];
    case 'ai_agent':
    case 'human_handoff':
    case 'end':
      return [];
    default:
      return [{ handle: 'next', label: '', target: (c.next as string | null) ?? null }];
  }
}

/** Returns a copy of the node with the edge on `handle` pointing at `target`. */
export function setEdge(node: FlowNode, handle: string, target: string | null): FlowNode {
  const c = structuredClone(node.config) as Record<string, unknown>;
  const [kind, id] = handle.split(':');
  if (kind === 'btn')
    (c.buttons as { id: string; next: string | null }[]).forEach((b) => b.id === id && (b.next = target));
  else if (kind === 'row')
    (c.rows as { id: string; next: string | null }[]).forEach((r) => r.id === id && (r.next = target));
  else if (kind === 'rule') (c.rules as { next: string | null }[])[Number(id)]!.next = target;
  else if (kind === 'else') c.elseNext = target;
  else c.next = target;
  return { ...node, config: c as NodeConfig };
}

export const NODE_DEFAULTS: { [T in NodeType]: () => NodeConfig<T> } = {
  start: () => ({ next: null }),
  send_message: () => ({ text: 'Hello!', next: null }),
  send_buttons: () => ({
    text: 'How can we help?',
    buttons: [
      { id: 'b1', title: 'Option 1', next: null },
      { id: 'b2', title: 'Option 2', next: null },
    ],
  }),
  send_list: () => ({
    text: 'Choose one:',
    button: 'Choose',
    rows: [
      { id: 'r1', title: 'Item 1', next: null },
      { id: 'r2', title: 'Item 2', next: null },
    ],
  }),
  send_media: () => ({ kind: 'image', url: 'https://example.com/image.jpg', caption: '', next: null }),
  ask_question: () => ({
    text: 'What is your name?',
    saveAs: 'name',
    validation: 'any',
    retryText: "Sorry, I didn't get that. Please try again.",
    next: null,
  }),
  condition: () => ({
    rules: [{ subject: 'last_reply', variable: '', op: 'contains', value: 'yes', next: null }],
    elseNext: null,
  }),
  set_variable: () => ({ variable: 'tag', value: 'lead', next: null }),
  save_lead: () => ({ nameVar: 'name', phoneVar: 'phone', notes: '', next: null }),
  tag_contact: () => ({ mode: 'add', tag: 'interested', next: null }),
  ai_agent: () => ({ note: '' }),
  human_handoff: () => ({ text: 'Connecting you with our team.' }),
  wait: () => ({ minutes: 60, next: null }),
  end: () => ({ text: 'Thank you!' }),
};

export const NODE_LABELS: Record<NodeType, string> = {
  start: 'Start',
  send_message: 'Message',
  send_buttons: 'Buttons',
  send_list: 'List',
  send_media: 'Media',
  ask_question: 'Question',
  condition: 'Condition',
  set_variable: 'Set variable',
  save_lead: 'Save lead',
  tag_contact: 'Tag contact',
  ai_agent: 'AI agent',
  human_handoff: 'Human handoff',
  wait: 'Wait',
  end: 'End',
};

export interface FlowDTO {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  status: 'DRAFT' | 'PUBLISHED';
  channelIds: string[];
  triggerType: TriggerType;
  triggerConfig: TriggerConfig;
  priority: number;
  draft: FlowGraph;
  publishedVersion: number;
  publishedAt: string | null;
  fallbackPolicy: FallbackPolicy;
  fallbackConfig: {
    maxReprompts: number;
    onExhaust: 'ai_agent' | 'human_handoff' | 'end';
    timeoutHours: number;
  };
  hasUnpublishedChanges: boolean;
  stats: {
    runs30d: number;
    completed30d: number;
    handedOff30d: number;
    active: number;
    lastRunAt: string | null;
  };
  createdAt: string;
  updatedAt: string;
}

/* ---------------- edges (Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/edges.ts) ---------------- */

export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  label: string;
}

/** One outgoing slot per edge a node can have (one handle per slot on the canvas). */
export const outgoingSlots = (node: FlowNode) =>
  edgesOf(node).map(({ handle, label }) => ({ id: handle, label }));

/** Canvas edges derived from node configs; dangling targets are skipped. */
export function deriveCanvasEdges(graph: FlowGraph): CanvasEdge[] {
  const keys = new Set(graph.nodes.map((n) => n.key));
  return graph.nodes.flatMap((n) =>
    edgesOf(n)
      .filter((e) => e.target && keys.has(e.target))
      .map((e) => ({
        id: `${n.key}|${e.handle}`,
        source: n.key,
        target: e.target!,
        sourceHandle: e.handle,
        label: e.label,
      })),
  );
}

/** Config change for dragging an edge from `handle` to `target` (null clears the slot). */
export const applyEdgeConnection = (node: FlowNode, handle: string, target: string | null) =>
  setEdge(node, handle, target);

/** Clears every reference to `deletedKey`; untouched nodes keep their identity. */
export function unlinkNodeReferences(nodes: FlowNode[], deletedKey: string): FlowNode[] {
  return nodes.map((n) =>
    edgesOf(n).reduce((acc, e) => (e.target === deletedKey ? setEdge(acc, e.handle, null) : acc), n),
  );
}

export type NodeCategory = 'messaging' | 'logic' | 'actions' | 'flow';
export const NODE_CATEGORY: Record<NodeType, NodeCategory> = {
  start: 'flow',
  send_message: 'messaging',
  send_buttons: 'messaging',
  send_list: 'messaging',
  send_media: 'messaging',
  ask_question: 'logic',
  condition: 'logic',
  set_variable: 'logic',
  wait: 'logic',
  save_lead: 'actions',
  tag_contact: 'actions',
  ai_agent: 'flow',
  human_handoff: 'flow',
  end: 'flow',
};
export const NODE_BLURBS: Record<NodeType, string> = {
  start: 'Where the flow begins',
  send_message: 'Send a text message',
  send_buttons: 'Up to 3 reply buttons',
  send_list: 'A menu of up to 10 options',
  send_media: 'Image, video or document by link',
  ask_question: 'Ask and save the answer',
  condition: 'Branch on a variable, field or reply',
  set_variable: 'Store a value for later',
  wait: 'Pause, then continue',
  save_lead: 'Save the customer as a lead',
  tag_contact: 'Add or remove a contact tag',
  ai_agent: 'Hand the chat to your AI agent',
  human_handoff: 'Hand the chat to your team',
  end: 'Finish the flow',
};
