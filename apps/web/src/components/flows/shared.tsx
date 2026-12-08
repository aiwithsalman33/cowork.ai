/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/shared.tsx.
 * Node metadata shared by the canvas, the palette, the forms and the minimap: icon, colour
 * family, category and a one-line summary. Changes: our node set and our light theme colours.
 */
'use client';
import {
  Bot,
  Clock,
  Flag,
  GitFork,
  HelpCircle,
  Image as ImageIcon,
  ListPlus,
  MessageCircle,
  MousePointerClick,
  PlayCircle,
  Tag,
  UserPlus,
  Users,
  Variable,
  type LucideIcon,
} from 'lucide-react';
import {
  NODE_BLURBS,
  NODE_CATEGORY,
  NODE_LABELS,
  type FlowNode,
  type NodeCategory,
  type NodeConfig,
  type NodeType,
} from '@cowork/shared/flows';
import { cn } from '@/lib/utils';

interface Hue {
  /** handles, minimap, icon chip background */
  solid: string;
  /** card header tint */
  soft: string;
  /** hover / selected ring */
  ring: string;
  /** label text (AA on white) */
  text: string;
}

const HUES = {
  emerald: { solid: '#16a34a', soft: '#ecfdf3', ring: '#86efac', text: '#166534' },
  sky: { solid: '#0284c7', soft: '#f0f9ff', ring: '#7dd3fc', text: '#075985' },
  violet: { solid: '#7c3aed', soft: '#f5f3ff', ring: '#c4b5fd', text: '#5b21b6' },
  indigo: { solid: '#4f46e5', soft: '#eef2ff', ring: '#a5b4fc', text: '#3730a3' },
  cyan: { solid: '#0891b2', soft: '#ecfeff', ring: '#67e8f9', text: '#155e75' },
  amber: { solid: '#d97706', soft: '#fffbeb', ring: '#fcd34d', text: '#92400e' },
  fuchsia: { solid: '#c026d3', soft: '#fdf4ff', ring: '#f0abfc', text: '#86198f' },
  slate: { solid: '#475569', soft: '#f8fafc', ring: '#cbd5e1', text: '#334155' },
  teal: { solid: '#0d9488', soft: '#f0fdfa', ring: '#5eead4', text: '#115e59' },
  rose: { solid: '#e11d48', soft: '#fff1f2', ring: '#fda4af', text: '#9f1239' },
  zinc: { solid: '#3f3f46', soft: '#fafafa', ring: '#d4d4d8', text: '#27272a' },
} satisfies Record<string, Hue>;

export const NODE_META: Record<NodeType, { icon: LucideIcon; hue: Hue }> = {
  start: { icon: PlayCircle, hue: HUES.emerald },
  send_message: { icon: MessageCircle, hue: HUES.sky },
  send_buttons: { icon: MousePointerClick, hue: HUES.violet },
  send_list: { icon: ListPlus, hue: HUES.indigo },
  send_media: { icon: ImageIcon, hue: HUES.cyan },
  ask_question: { icon: HelpCircle, hue: HUES.amber },
  condition: { icon: GitFork, hue: HUES.fuchsia },
  set_variable: { icon: Variable, hue: HUES.slate },
  wait: { icon: Clock, hue: HUES.slate },
  save_lead: { icon: UserPlus, hue: HUES.teal },
  tag_contact: { icon: Tag, hue: HUES.teal },
  ai_agent: { icon: Bot, hue: HUES.emerald },
  human_handoff: { icon: Users, hue: HUES.rose },
  end: { icon: Flag, hue: HUES.zinc },
};

export const nodeColors = (t: NodeType) => NODE_META[t].hue;

export const CATEGORY_LABEL: Record<NodeCategory, string> = {
  messaging: 'Messages',
  logic: 'Logic',
  actions: 'Actions',
  flow: 'Flow control',
};

/** Palette groups (start is never added from the palette: a flow has exactly one). */
export function groupNodeTypesByCategory(types: NodeType[]) {
  const order: NodeCategory[] = ['messaging', 'logic', 'actions', 'flow'];
  return order
    .map((id) => ({ id, types: types.filter((t) => NODE_CATEGORY[t] === id) }))
    .filter((g) => g.types.length);
}

export function NodeIconChip({
  type,
  size = 28,
  iconSize = 16,
  className,
}: {
  type: NodeType;
  size?: number;
  iconSize?: number;
  className?: string;
}) {
  const { icon: Icon, hue } = NODE_META[type];
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-lg text-white', className)}
      style={{ width: size, height: size, background: hue.solid }}
      aria-hidden
    >
      <Icon style={{ width: iconSize, height: iconSize }} strokeWidth={1.9} />
    </span>
  );
}

export const nodeLabel = (t: NodeType) => NODE_LABELS[t];
export const nodeBlurb = (t: NodeType) => NODE_BLURBS[t];

const minutes = (m: number) => (m >= 60 ? `${Math.round(m / 6) / 10} h` : `${m} min`);

/** One-line description of what a node does (used where there is no message preview). */
export function summarizeNode(n: FlowNode): string {
  const c = n.config as Record<string, unknown>;
  switch (n.type) {
    case 'start':
      return 'The flow starts here';
    case 'condition': {
      const rules = (c.rules as NodeConfig<'condition'>['rules']) ?? [];
      return rules
        .map((r) => {
          const subj =
            r.subject === 'last_reply'
              ? 'last reply'
              : r.subject === 'tag'
                ? `tag ${r.variable}`
                : r.subject === 'contact'
                  ? `contact ${r.variable}`
                  : r.variable;
          const op = {
            equals: 'is',
            not_equals: 'is not',
            contains: 'contains',
            gt: '>',
            lt: '<',
            exists: 'is set',
            not_exists: 'is empty',
          }[r.op];
          return r.subject === 'tag'
            ? `has ${subj.replace('tag ', 'tag “')}”`
            : `${subj} ${op}${r.value && !['exists', 'not_exists'].includes(r.op) ? ` “${r.value}”` : ''}`;
        })
        .join(' · ');
    }
    case 'set_variable':
      return `${c.variable} = ${c.value}`;
    case 'save_lead':
      return 'Saves name and phone as a lead';
    case 'tag_contact':
      return `${c.mode === 'remove' ? 'Remove' : 'Add'} tag “${c.tag}”`;
    case 'ai_agent':
      return 'Your AI agent takes over';
    case 'human_handoff':
      return 'Your team takes over (AI paused 24 h)';
    case 'wait':
      return `Wait ${minutes(Number(c.minutes))}`;
    case 'end':
      return (c.text as string) || 'Flow ends';
    case 'send_media':
      return `${c.kind}: ${c.url}`;
    default:
      return String(c.text ?? '');
  }
}

/** Does this node render as native buttons/list on a channel type, or as a numbered text menu? */
export function renderHint(type: NodeType, channelTypes: string[]): string | null {
  if (type !== 'send_buttons' && type !== 'send_list') return null;
  if (!channelTypes.length) return null;
  const native = channelTypes.filter((t) => t !== 'WHATSAPP_QR');
  const menu = channelTypes.includes('WHATSAPP_QR');
  if (native.length && menu) return 'Native on Telegram / WhatsApp API · numbered menu on WhatsApp QR';
  return menu ? 'Numbered menu (“Reply 1, 2 or 3”) on WhatsApp QR' : 'Native buttons';
}
