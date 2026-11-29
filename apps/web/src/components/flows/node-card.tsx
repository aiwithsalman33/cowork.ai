'use client';
import { memo } from 'react';
import { Handle, Position, type NodeProps, type Node } from '@xyflow/react';
import {
  Bot,
  Clock,
  Flag,
  GitBranch,
  HelpCircle,
  Image as ImageIcon,
  List,
  MessageSquare,
  MousePointerClick,
  Play,
  UserPlus,
  Users,
  Variable,
  type LucideIcon,
} from 'lucide-react';
import { NODE_LABELS, edgesOf, type FlowNode, type NodeType } from '@cowork/shared';
import { cn } from '@/lib/utils';

export const NODE_STYLE: Record<NodeType, { icon: LucideIcon; accent: string }> = {
  start: { icon: Play, accent: 'bg-emerald-600' },
  send_message: { icon: MessageSquare, accent: 'bg-sky-600' },
  send_buttons: { icon: MousePointerClick, accent: 'bg-violet-600' },
  send_list: { icon: List, accent: 'bg-violet-600' },
  send_media: { icon: ImageIcon, accent: 'bg-sky-600' },
  ask_question: { icon: HelpCircle, accent: 'bg-amber-600' },
  condition: { icon: GitBranch, accent: 'bg-orange-600' },
  set_variable: { icon: Variable, accent: 'bg-slate-600' },
  save_lead: { icon: UserPlus, accent: 'bg-teal-600' },
  ai_agent: { icon: Bot, accent: 'bg-green-700' },
  human_handoff: { icon: Users, accent: 'bg-rose-600' },
  wait: { icon: Clock, accent: 'bg-slate-600' },
  end: { icon: Flag, accent: 'bg-zinc-700' },
};

export type CardData = { node: FlowNode; issues: number; hits?: number; active?: boolean };
export type CardNode = Node<CardData, 'card'>;

function summary(n: FlowNode): string {
  const c = n.config as Record<string, unknown>;
  switch (n.type) {
    case 'start':
      return 'Flow starts here';
    case 'send_media':
      return `${c.kind}: ${c.url}`;
    case 'condition':
      return 'If … then …';
    case 'set_variable':
      return `${c.variable} = ${c.value}`;
    case 'save_lead':
      return 'Saves a lead';
    case 'ai_agent':
      return 'The AI continues the chat';
    case 'wait':
      return `Wait ${Number(c.minutes) >= 60 ? `${Math.round(Number(c.minutes) / 6) / 10} h` : `${c.minutes} min`}`;
    default:
      return String(c.text ?? '');
  }
}

function NodeCardImpl({ data, selected }: NodeProps<CardNode>) {
  const { node, issues, hits, active } = data;
  const { icon: Icon, accent } = NODE_STYLE[node.type];
  const edges = edgesOf(node);
  const branched = edges.length > 1 || node.type === 'condition';
  return (
    <div
      className={cn(
        'w-[230px] overflow-hidden rounded-xl border bg-surface shadow-sm transition-shadow',
        selected && 'ring-2 ring-primary',
        active && 'ring-2 ring-amber-500',
        issues > 0 && !selected && 'border-danger',
      )}
    >
      {node.type !== 'start' && (
        <Handle
          type="target"
          position={Position.Top}
          className="!h-3 !w-3 !border-2 !border-white !bg-slate-400"
        />
      )}
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className={cn('flex h-6 w-6 items-center justify-center rounded-md text-white', accent)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="text-xs font-semibold">{NODE_LABELS[node.type]}</span>
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{node.key}</span>
      </div>
      <div className="line-clamp-3 px-3 py-2 text-xs text-muted-foreground">{summary(node) || '—'}</div>
      {(issues > 0 || hits !== undefined) && (
        <div className="flex gap-2 px-3 pb-2 text-[10px]">
          {issues > 0 && (
            <span className="font-semibold text-danger">
              {issues} issue{issues > 1 ? 's' : ''}
            </span>
          )}
          {hits !== undefined && <span className="text-muted-foreground">{hits} visits (30 d)</span>}
        </div>
      )}
      {branched ? (
        <div className="border-t">
          {edges.map((e) => (
            <div
              key={e.handle}
              className="relative flex items-center justify-end border-b px-3 py-1.5 text-[11px] last:border-b-0"
            >
              <span className="truncate">{e.label || 'Next'}</span>
              <Handle
                id={e.handle}
                type="source"
                position={Position.Right}
                className={cn(
                  '!h-3 !w-3 !border-2 !border-white',
                  e.target ? '!bg-primary' : '!bg-slate-300',
                )}
              />
            </div>
          ))}
        </div>
      ) : (
        edges.map((e) => (
          <Handle
            key={e.handle}
            id={e.handle}
            type="source"
            position={Position.Bottom}
            className={cn('!h-3 !w-3 !border-2 !border-white', e.target ? '!bg-primary' : '!bg-slate-300')}
          />
        ))
      )}
    </div>
  );
}

export const NodeCard = memo(NodeCardImpl);
