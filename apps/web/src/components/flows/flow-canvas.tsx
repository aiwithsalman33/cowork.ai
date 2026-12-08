/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/flow-canvas.tsx.
 * Canvas view of a flow: one card per node, edges derived from node configs, one labelled
 * source handle per slot, drag-to-connect, Delete/Backspace, auto-layout on first open,
 * fitView capped at 100% zoom. Changes: 280 px cards with a WhatsApp-style message preview,
 * "+" on each output to add-and-connect, palette drag-and-drop, snap to grid, a styled
 * collapsible minimap, multi-select, ⌘Z/⇧⌘Z and ⌘C/⌘V, run stats on nodes.
 */
'use client';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import { Map as MapIcon, Plus } from 'lucide-react';
import { CARD_WIDTH, dagreLayout, shouldAutoLayout } from '@cowork/shared/flow-layout';
import {
  NODE_TYPES,
  deriveCanvasEdges,
  outgoingSlots,
  type FlowNode,
  type NodeConfig,
  type NodeType,
} from '@cowork/shared/flows';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFlowEditor } from './flow-editor-state';
import {
  CATEGORY_LABEL,
  NODE_META,
  NodeIconChip,
  groupNodeTypesByCategory,
  nodeColors,
  nodeLabel,
  renderHint,
  summarizeNode,
} from './shared';

export const PALETTE_TYPES = NODE_TYPES.filter((t) => t !== 'start') as NodeType[];
export const DND_MIME = 'application/x-cowork-node';

interface CardData extends Record<string, unknown> {
  node: FlowNode;
  errors: number;
  flashed: boolean;
  active: boolean;
  hits?: number;
  hint: string | null;
  readOnly: boolean;
}
type CardNode = Node<CardData, 'card'>;

/** Slot colour: condition rules green, "else" rose; everything else the node's own hue. */
function slotColor(type: NodeType, slot: string, fallback: string) {
  if (type === 'condition')
    return slot === 'else' ? nodeColors('human_handoff').solid : nodeColors('start').solid;
  return fallback;
}

function AddFromHandle({ nodeKey, handle }: { nodeKey: string; handle: string }) {
  const { addConnected, readOnly } = useFlowEditor();
  if (readOnly) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="nodrag absolute -right-9 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border bg-white text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-primary group-hover:opacity-100 focus-visible:opacity-100"
        aria-label="Add a step here"
      >
        <Plus className="h-3 w-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {groupNodeTypesByCategory(PALETTE_TYPES).map((g, i) => (
          <div key={g.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{CATEGORY_LABEL[g.id]}</DropdownMenuLabel>
            {g.types.map((t) => (
              <DropdownMenuItem key={t} onSelect={() => addConnected(nodeKey, handle, t)}>
                <NodeIconChip type={t} size={20} iconSize={12} className="rounded-md" />
                {nodeLabel(t)}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** WhatsApp-style bubble with the message text, and buttons as chips. */
function MessagePreview({ node }: { node: FlowNode }) {
  const c = node.config as Record<string, unknown>;
  const text =
    node.type === 'send_media'
      ? (c.caption as string) || ''
      : node.type === 'end' || node.type === 'human_handoff'
        ? (c.text as string) || ''
        : (c.text as string) || '';
  const isMessage =
    ['send_message', 'send_buttons', 'send_list', 'ask_question', 'send_media'].includes(node.type) ||
    (['end', 'human_handoff'].includes(node.type) && text);
  if (!isMessage)
    return (
      <p className="line-clamp-3 text-[13px] leading-snug text-muted-foreground">{summarizeNode(node)}</p>
    );
  return (
    <div className="space-y-1.5">
      {node.type === 'send_media' && (
        <div className="flex h-16 items-center justify-center overflow-hidden rounded-lg bg-surface-muted text-[11px] text-muted-foreground">
          {c.kind === 'image' && typeof c.url === 'string' && c.url.startsWith('https://') ? (
            <img src={c.url} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span className="capitalize">{String(c.kind)}</span>
          )}
        </div>
      )}
      {text && (
        <div className="rounded-lg rounded-tl-none bg-[#f0fdf4] px-2.5 py-1.5 text-[13px] leading-snug text-foreground">
          <span className="line-clamp-4 whitespace-pre-wrap">{text}</span>
        </div>
      )}
      {node.type === 'send_list' && (
        <div className="rounded-lg border border-dashed px-2 py-1 text-center text-[12px] font-medium text-primary">
          ☰ {String(c.button ?? 'Choose')}
        </div>
      )}
      {node.type === 'ask_question' && (
        <div className="text-[11px] text-muted-foreground">
          Saves the answer as <code className="font-mono">{String(c.saveAs)}</code>
          {c.validation !== 'any' ? ` · ${String(c.validation)}` : ''}
        </div>
      )}
    </div>
  );
}

function FlowNodeCardImpl({ data, selected }: NodeProps<CardNode>) {
  const { node, errors, flashed, active, hits, hint, readOnly } = data;
  const hue = nodeColors(node.type);
  const slots = outgoingSlots(node);
  const multi = slots.length > 1 || node.type === 'condition';
  return (
    <div
      style={{
        width: CARD_WIDTH,
        borderColor: selected ? hue.solid : undefined,
        boxShadow: selected ? `0 0 0 1px ${hue.solid}, 0 12px 32px -14px ${hue.ring}` : undefined,
      }}
      className={cn(
        'group relative rounded-2xl border bg-white text-left shadow-[0_1px_3px_rgba(15,31,22,0.08)] transition-[box-shadow,border-color]',
        !selected && 'hover:border-[var(--ring)]',
        errors > 0 && !selected && 'border-red-300',
        flashed && '!border-amber-400 ring-2 ring-amber-300',
        active && 'ring-2 ring-amber-400',
      )}
    >
      {node.type !== 'start' && (
        <Handle
          type="target"
          position={Position.Top}
          className="!h-3 !w-3 !border-2 !border-white !bg-slate-400"
        />
      )}
      <div className="flex items-center gap-2 rounded-t-2xl px-3.5 py-2.5" style={{ background: hue.soft }}>
        <NodeIconChip type={node.type} size={26} iconSize={15} />
        <span className="text-[13px] font-semibold" style={{ color: hue.text }}>
          {nodeLabel(node.type)}
        </span>
        <code className="ml-auto truncate font-mono text-[11px] text-muted-foreground">{node.key}</code>
      </div>
      <div className="px-3.5 py-3">
        <MessagePreview node={node} />
        {hint && <div className="mt-2 text-[11px] text-muted-foreground">{hint}</div>}
        {(errors > 0 || hits !== undefined) && (
          <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
            {errors > 0 && (
              <span className="font-semibold text-red-600">
                {errors} issue{errors > 1 ? 's' : ''}
              </span>
            )}
            {hits !== undefined && (
              <span className="rounded-full bg-primary-tint px-2 py-0.5 font-medium text-primary">
                {hits} reached
              </span>
            )}
          </div>
        )}
      </div>
      {multi ? (
        <div className="flex flex-col gap-1.5 border-t px-3.5 py-2.5">
          {slots.map((s) => (
            <div key={s.id} className="relative flex items-center justify-between gap-2">
              <span
                className="max-w-[210px] truncate rounded-full border px-2.5 py-0.5 text-[12px] font-medium"
                style={{ borderColor: slotColor(node.type, s.id, hue.ring), color: hue.text }}
                title={s.label || 'Next'}
              >
                {s.label || 'Next'}
              </span>
              <Handle
                id={s.id}
                type="source"
                position={Position.Right}
                style={{ background: slotColor(node.type, s.id, hue.solid) }}
                className="!-right-[22px] !h-3 !w-3 !border-2 !border-white"
              />
              {!readOnly && <AddFromHandle nodeKey={node.key} handle={s.id} />}
            </div>
          ))}
        </div>
      ) : (
        slots.map((s) => (
          <div key={s.id}>
            <Handle
              id={s.id}
              type="source"
              position={Position.Bottom}
              style={{ background: hue.solid }}
              className="!h-3 !w-3 !border-2 !border-white"
            />
            {!readOnly && (
              <div className="absolute -bottom-3 left-1/2 translate-x-4">
                <AddFromHandle nodeKey={node.key} handle={s.id} />
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
const FlowNodeCard = memo(FlowNodeCardImpl);
const nodeTypes = { card: FlowNodeCard };

export function FlowCanvas({
  activeNode,
  stats,
  channelTypes,
}: {
  activeNode: string | null;
  stats: Record<string, number> | null;
  channelTypes: string[];
}) {
  const ed = useFlowEditor();
  const rf = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const [miniOpen, setMiniOpen] = useState(true);
  // measured card sizes: controlled nodes must carry them back, or the minimap draws nothing
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  const dragging = useRef(false);

  // auto-layout once for flows nobody has arranged yet (wacrm behaviour)
  const laidOut = useRef(false);
  useEffect(() => {
    if (laidOut.current || ed.readOnly) return;
    laidOut.current = true;
    if (shouldAutoLayout(ed.graph) && ed.graph.nodes.length > 1) {
      const g = dagreLayout(ed.graph);
      ed.moveNodes(Object.fromEntries(g.nodes.map((n) => [n.key, n.position])), false);
      window.setTimeout(() => rf.fitView({ padding: 0.15, maxZoom: 1, minZoom: 0.85 }), 50);
    }
  }, [ed, rf]);

  const errorsByNode = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of ed.issues)
      if (i.nodeKey && i.level === 'error') m.set(i.nodeKey, (m.get(i.nodeKey) ?? 0) + 1);
    return m;
  }, [ed.issues]);

  const nodes: CardNode[] = useMemo(
    () =>
      ed.graph.nodes.map((n) => ({
        id: n.key,
        type: 'card' as const,
        position: n.position,
        ...(sizes[n.key] ? { measured: sizes[n.key] } : {}),
        selected: ed.selected.includes(n.key),
        draggable: !ed.readOnly,
        data: {
          node: n,
          errors: errorsByNode.get(n.key) ?? 0,
          flashed: ed.flashKey === n.key,
          active: activeNode === n.key,
          hits: stats ? (stats[n.key] ?? 0) : undefined,
          hint: renderHint(n.type, channelTypes),
          readOnly: ed.readOnly,
        },
      })),
    [ed.graph, ed.selected, ed.flashKey, ed.readOnly, errorsByNode, activeNode, stats, channelTypes, sizes],
  );
  const edges: Edge[] = useMemo(
    () =>
      deriveCanvasEdges(ed.graph).map((e) => ({
        ...e,
        type: 'smoothstep',
        animated: activeNode === e.source,
        label: e.label || undefined,
        labelStyle: { fill: '#5E6E64', fontSize: 12, fontWeight: 500 },
        labelBgStyle: { fill: '#ffffff' },
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 6,
        style: { stroke: '#9fb5a6', strokeWidth: 1.75 },
      })),
    [ed.graph, activeNode],
  );

  // centre the node the validation panel asked for
  useEffect(() => {
    if (!ed.flashKey) return;
    const n = ed.graph.nodes.find((x) => x.key === ed.flashKey);
    if (n)
      rf.setCenter(n.position.x + CARD_WIDTH / 2, n.position.y + 80, {
        zoom: Math.max(rf.getZoom(), 0.8),
        duration: 400,
      });
  }, [ed.flashKey, ed.graph.nodes, rf]);

  const onNodesChange = useCallback(
    (changes: NodeChange<CardNode>[]) => {
      const moves: Record<string, { x: number; y: number }> = {};
      let sel: string[] | null = null;
      let finished = false;
      for (const c of changes) {
        if (c.type === 'position' && c.position) {
          moves[c.id] = c.position;
          if (c.dragging) dragging.current = true;
          else if (dragging.current) finished = true;
        }
        if (c.type === 'dimensions' && c.dimensions) {
          const d = c.dimensions;
          setSizes((prev) =>
            prev[c.id]?.width === d.width && prev[c.id]?.height === d.height
              ? prev
              : { ...prev, [c.id]: { width: d.width, height: d.height } },
          );
        }
        if (c.type === 'select') {
          sel ??= [...ed.selected];
          sel = c.selected ? [...new Set([...sel, c.id])] : sel.filter((k) => k !== c.id);
        }
      }
      if (Object.keys(moves).length) {
        // live drag frames are not separate undo steps; the drop is
        ed.moveNodes(moves, finished);
        if (finished) dragging.current = false;
      }
      if (sel) ed.select(sel);
    },
    [ed],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return;
      ed.connectEdge(c.source, c.sourceHandle ?? 'next', c.target);
    },
    [ed],
  );

  // keyboard: ⌘Z / ⇧⌘Z / ⌘Y undo-redo, ⌘C / ⌘V copy-paste
  useEffect(() => {
    if (ed.readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement).closest(
          'input, textarea, select, [contenteditable], [role="combobox"], [role="dialog"]',
        )
      )
        return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        if (e.shiftKey) ed.redo();
        else ed.undo();
      } else if (k === 'y') {
        e.preventDefault();
        ed.redo();
      } else if (k === 'c') ed.copy();
      else if (k === 'v') {
        e.preventDefault();
        ed.paste();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ed]);

  // palette drag-and-drop
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      const type = e.dataTransfer.getData(DND_MIME) as NodeType;
      if (!type || ed.readOnly) return;
      e.preventDefault();
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      ed.addNode(type, { x: Math.round((p.x - CARD_WIDTH / 2) / 20) * 20, y: Math.round(p.y / 20) * 20 });
    },
    [ed, rf],
  );

  return (
    <div ref={wrapper} className="h-full w-full" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onConnect={onConnect}
        onNodesDelete={(del) => ed.removeNodes(del.map((d) => d.id))}
        onEdgesDelete={(del) => del.forEach((d) => ed.connectEdge(d.source, d.sourceHandle ?? 'next', null))}
        onPaneClick={() => ed.select([])}
        nodesConnectable={!ed.readOnly}
        nodesDraggable={!ed.readOnly}
        elementsSelectable
        edgesFocusable={!ed.readOnly}
        deleteKeyCode={ed.readOnly ? null : ['Backspace', 'Delete']}
        multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
        selectionOnDrag={false}
        snapToGrid
        snapGrid={[20, 20]}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1, minZoom: 0.85 }}
        minZoom={0.4}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#cfdcd3" />
        <Controls
          showInteractive={false}
          position="bottom-left"
          className="!overflow-hidden !rounded-xl !border !border-[#E6EEE9] !bg-white !shadow-sm [&_button]:!border-[#E6EEE9] [&_button]:!bg-white"
        />
        {miniOpen && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeColor={(n) => NODE_META[(n.data as CardData).node.type].hue.solid}
            nodeStrokeWidth={0}
            nodeBorderRadius={10}
            maskColor="rgba(236,253,243,0.6)"
            bgColor="#ffffff"
            style={{ width: 200, height: 130, marginBottom: 48 }}
            className="!overflow-hidden !rounded-2xl !border !border-[#E6EEE9] !shadow-sm"
          />
        )}
        <Panel position="bottom-right" className="!m-3">
          <button
            type="button"
            onClick={() => setMiniOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-full border border-[#E6EEE9] bg-white px-3 py-1.5 text-[12px] font-medium text-muted-foreground shadow-sm hover:text-foreground"
            aria-expanded={miniOpen}
          >
            <MapIcon className="h-3.5 w-3.5" /> {miniOpen ? 'Hide map' : 'Show map'}
          </button>
        </Panel>
      </ReactFlow>
    </div>
  );
}

export type { NodeConfig };
