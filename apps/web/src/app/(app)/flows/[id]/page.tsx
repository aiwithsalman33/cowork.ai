'use client';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  type Connection,
  type Edge,
  type NodeChange,
  type EdgeChange,
  useReactFlow,
} from '@xyflow/react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FlaskConical,
  LayoutGrid,
  Loader2,
  Redo2,
  Undo2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  NODE_LABELS,
  NODE_TYPES,
  edgesOf,
  validateFlow,
  type ChannelDTO,
  type FallbackPolicy,
  type FlowDTO,
  type FlowIssue,
  type NodeType,
  type TriggerType,
} from '@cowork/shared';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/misc';
import { StatusPill } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/form-controls';
import { NodeCard, NODE_STYLE, type CardNode } from '@/components/flows/node-card';
import { ConfigPanel } from '@/components/flows/config-panel';
import { Simulator } from '@/components/flows/simulator';
import { RunsView } from '@/components/flows/runs-view';
import {
  addNode,
  autoLayout,
  commit,
  connect,
  copyNodes,
  flowVariables,
  initEditor,
  moveNodes,
  pasteNodes,
  redo,
  removeNodes,
  undo,
  updateConfig,
  type EditorState,
} from '@/lib/flow-editor';
import { ApiError, get, post, put } from '@/lib/api';

const nodeTypes = { card: NodeCard };
type Settings = Pick<FlowDTO, 'name' | 'triggerType' | 'triggerConfig' | 'fallbackPolicy'>;

function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function FlowEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { data } = useQuery({
    queryKey: ['flow', id],
    queryFn: () => get<{ flow: FlowDTO }>(`/flows/${id}`),
  });
  if (!data) return <Skeleton className="h-[70vh]" />;
  return (
    <ReactFlowProvider>
      <Editor flow={data.flow} />
    </ReactFlowProvider>
  );
}

function Editor({ flow }: { flow: FlowDTO }) {
  const qc = useQueryClient();
  const wide = useWide();
  const readOnly = !wide;
  const rf = useReactFlow();
  const [ed, setEd] = useState<EditorState>(() => initEditor(flow.draft));
  const [settings, setSettings] = useState<Settings>({
    name: flow.name,
    triggerType: flow.triggerType,
    triggerConfig: flow.triggerConfig,
    fallbackPolicy: flow.fallbackPolicy,
  });
  const [save, setSave] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [meta, setMeta] = useState({
    status: flow.status,
    version: flow.publishedVersion,
    unpublished: flow.hasUnpublishedChanges,
  });
  const [testing, setTesting] = useState(false);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [kwText, setKwText] = useState(flow.triggerConfig.keywords.join(', '));
  const clipboard = useRef<ReturnType<typeof copyNodes>>([]);
  const first = useRef(true);

  const issues = useMemo(() => validateFlow(ed.graph), [ed.graph]);
  const byNode = useMemo(() => {
    const m = new Map<string, FlowIssue[]>();
    for (const i of issues) if (i.nodeKey) m.set(i.nodeKey, [...(m.get(i.nodeKey) ?? []), i]);
    return m;
  }, [issues]);
  const errors = issues.filter((i) => i.level === 'error').length;
  const vars = useMemo(() => flowVariables(ed.graph), [ed.graph]);

  // autosave (debounced)
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (readOnly) return;
    setSave('dirty');
    const t = setTimeout(async () => {
      setSave('saving');
      try {
        await put(`/flows/${flow.id}`, { ...settings, draft: ed.graph });
        setSave('saved');
        setMeta((m) => ({ ...m, unpublished: true }));
      } catch (err) {
        setSave('error');
        toast.error(err instanceof ApiError ? err.message : 'Could not save');
      }
    }, 800);
    return () => clearTimeout(t);
  }, [ed.graph, settings, flow.id, readOnly]);

  const nodes: CardNode[] = useMemo(
    () =>
      ed.graph.nodes.map((n) => ({
        id: n.key,
        type: 'card' as const,
        position: n.position,
        selected: ed.selected.includes(n.key),
        draggable: !readOnly,
        data: {
          node: n,
          issues: (byNode.get(n.key) ?? []).filter((i) => i.level === 'error').length,
          active: activeNode === n.key,
        },
      })),
    [ed.graph, ed.selected, byNode, activeNode, readOnly],
  );
  const edges: Edge[] = useMemo(
    () =>
      ed.graph.nodes.flatMap((n) =>
        edgesOf(n)
          .filter((e) => e.target)
          .map((e) => ({
            id: `${n.key}|${e.handle}`,
            source: n.key,
            sourceHandle: e.handle,
            target: e.target!,
            type: 'smoothstep',
            animated: activeNode === n.key,
            style: { strokeWidth: 2 },
          })),
      ),
    [ed.graph, activeNode],
  );

  const onNodesChange = useCallback(
    (changes: NodeChange<CardNode>[]) => {
      setEd((s) => {
        let next = s;
        const moves: Record<string, { x: number; y: number }> = {};
        let moved = false;
        for (const c of changes) {
          if (c.type === 'position' && c.position) {
            moves[c.id] = c.position;
            moved = true;
          }
          if (c.type === 'select')
            next = {
              ...next,
              selected: c.selected
                ? [...new Set([...next.selected, c.id])]
                : next.selected.filter((k) => k !== c.id),
            };
        }
        if (moved) {
          // positions while dragging are not separate undo steps
          const dragging = changes.some((c) => c.type === 'position' && c.dragging);
          const g = moveNodes(next.graph, moves);
          next = dragging ? { ...next, graph: g } : commit(next, g);
        }
        const removed = changes.filter((c) => c.type === 'remove').map((c) => c.id);
        if (removed.length && !readOnly)
          next = commit({ ...next, selected: [] }, removeNodes(next.graph, removed));
        return next;
      });
    },
    [readOnly],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      if (readOnly) return;
      const removed = changes.filter((c) => c.type === 'remove');
      if (!removed.length) return;
      setEd((s) =>
        commit(
          s,
          removed.reduce((g, c) => {
            const [src, handle] = c.id.split('|');
            return connect(g, src!, handle!, null);
          }, s.graph),
        ),
      );
    },
    [readOnly],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (readOnly || !c.source || !c.target || c.source === c.target) return;
      setEd((s) => commit(s, connect(s.graph, c.source, c.sourceHandle ?? 'next', c.target)));
    },
    [readOnly],
  );

  function add(type: NodeType) {
    const center = rf.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    setEd((s) => {
      const { graph, key } = addNode(s.graph, type, {
        x: center.x - 115 + Math.random() * 40,
        y: center.y - 60 + Math.random() * 40,
      });
      return { ...commit(s, graph), selected: [key] };
    });
  }

  // keyboard: undo/redo, copy/paste
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable], [role="combobox"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        setEd((s) => (e.shiftKey ? redo(s) : undo(s)));
      } else if (k === 'y') {
        e.preventDefault();
        setEd(redo);
      } else if (k === 'c') {
        clipboard.current = copyNodes(ed.graph, ed.selected);
      } else if (k === 'v' && clipboard.current.length) {
        e.preventDefault();
        setEd((s) => {
          const { graph, keys } = pasteNodes(s.graph, clipboard.current);
          return { ...commit(s, graph), selected: keys };
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [readOnly, ed.graph, ed.selected]);

  async function publish() {
    try {
      await put(`/flows/${flow.id}`, { ...settings, draft: ed.graph });
      const res = await post<{ flow: FlowDTO }>(`/flows/${flow.id}/publish`);
      setMeta({ status: res.flow.status, version: res.flow.publishedVersion, unpublished: false });
      setSave('saved');
      toast.success(`Published version ${res.flow.publishedVersion}. Turn it on from the Flows list.`);
      qc.invalidateQueries({ queryKey: ['flows'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not publish');
    }
  }

  const selectedNode =
    ed.selected.length === 1 ? ed.graph.nodes.find((n) => n.key === ed.selected[0]) : undefined;

  return (
    <div className="-m-4 flex h-[calc(100dvh-4rem)] flex-col sm:-m-6 lg:-m-8">
      <div className="flex flex-wrap items-center gap-2 border-b bg-surface px-4 py-2">
        <Link
          href="/flows"
          className="text-muted-foreground hover:text-foreground"
          aria-label="Back to flows"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <Input
          value={settings.name}
          onChange={(e) => setSettings((s) => ({ ...s, name: e.target.value }))}
          className="h-8 w-48 border-transparent font-semibold hover:border-border"
          maxLength={80}
          disabled={readOnly}
          aria-label="Flow name"
        />
        {meta.status === 'DRAFT' ? (
          <StatusPill variant="secondary">Draft</StatusPill>
        ) : meta.unpublished ? (
          <StatusPill variant="warning">v{meta.version} live · unpublished changes</StatusPill>
        ) : (
          <StatusPill variant="success">v{meta.version} live</StatusPill>
        )}
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {save === 'saving' || save === 'dirty' ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> Saving
            </span>
          ) : save === 'error' ? (
            <span className="text-danger">Not saved</span>
          ) : (
            'Saved'
          )}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {!readOnly && (
            <>
              <IconButton label="Undo" size="sm" disabled={!ed.past.length} onClick={() => setEd(undo)}>
                <Undo2 />
              </IconButton>
              <IconButton label="Redo" size="sm" disabled={!ed.future.length} onClick={() => setEd(redo)}>
                <Redo2 />
              </IconButton>
              <IconButton
                label="Tidy layout"
                size="sm"
                onClick={() => {
                  setEd((s) => commit(s, autoLayout(s.graph)));
                  setTimeout(() => rf.fitView({ padding: 0.2 }), 50);
                }}
              >
                <LayoutGrid />
              </IconButton>
            </>
          )}
          <span
            className={`mx-1 inline-flex items-center gap-1 text-xs ${errors ? 'text-danger' : 'text-success'}`}
          >
            {errors ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {errors ? `${errors} error${errors > 1 ? 's' : ''}` : 'Valid'}
          </span>
          <Button size="sm" variant={testing ? 'secondary' : 'outline'} onClick={() => setTesting((t) => !t)}>
            <FlaskConical /> Test
          </Button>
          {!readOnly && (
            <Button size="sm" onClick={publish} disabled={errors > 0}>
              <Upload /> Publish
            </Button>
          )}
        </div>
      </div>
      {readOnly && (
        <div className="bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Editing works on screens 1024 px or wider. This view is read-only.
        </div>
      )}

      <Tabs defaultValue="editor" className="flex min-h-0 flex-1 flex-col">
        <TabsList variant="underline" className="px-4">
          <TabsTrigger value="editor">Editor</TabsTrigger>
          <TabsTrigger value="runs">Runs</TabsTrigger>
        </TabsList>
        <TabsContent value="editor" className="mt-0 flex min-h-0 flex-1">
          {!readOnly && (
            <aside
              className="w-44 shrink-0 overflow-y-auto border-r bg-surface p-2 scrollbar-thin"
              aria-label="Add a step"
            >
              <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Add step
              </div>
              {NODE_TYPES.filter((t) => t !== 'start').map((t) => {
                const { icon: Icon, accent } = NODE_STYLE[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => add(t)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-muted"
                  >
                    <span className={`flex h-5 w-5 items-center justify-center rounded text-white ${accent}`}>
                      <Icon className="h-3 w-3" />
                    </span>
                    {NODE_LABELS[t]}
                  </button>
                );
              })}
            </aside>
          )}
          <div className="relative min-w-0 flex-1 bg-surface-muted">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onPaneClick={() => setEd((s) => ({ ...s, selected: [] }))}
              nodesConnectable={!readOnly}
              elementsSelectable
              deleteKeyCode={readOnly ? null : ['Delete', 'Backspace']}
              multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.2}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable className="!hidden md:!block" />
            </ReactFlow>
          </div>
          <aside
            className="w-80 shrink-0 overflow-y-auto border-l bg-surface p-4 scrollbar-thin"
            aria-label="Step settings"
          >
            {testing ? (
              <div className="-m-4 h-[calc(100%+2rem)]">
                <Simulator graph={ed.graph} fallback={settings.fallbackPolicy} onActiveNode={setActiveNode} />
              </div>
            ) : selectedNode ? (
              <ConfigPanel
                key={selectedNode.key}
                node={selectedNode}
                issues={byNode.get(selectedNode.key) ?? []}
                vars={vars}
                readOnly={readOnly}
                onChange={(config) =>
                  setEd((s) => commit(s, updateConfig(s.graph, selectedNode.key, config)))
                }
                onDelete={() =>
                  setEd((s) => commit({ ...s, selected: [] }, removeNodes(s.graph, [selectedNode.key])))
                }
              />
            ) : (
              <FlowSettings
                flowId={flow.id}
                settings={settings}
                kwText={kwText}
                readOnly={readOnly}
                onKw={(t) => {
                  setKwText(t);
                  setSettings((s) => ({
                    ...s,
                    triggerConfig: {
                      ...s.triggerConfig,
                      keywords: t
                        .split(',')
                        .map((k) => k.trim())
                        .filter(Boolean)
                        .slice(0, 20),
                    },
                  }));
                }}
                onChange={(p) => setSettings((s) => ({ ...s, ...p }))}
                issues={issues}
                onSelect={(k) => setEd((s) => ({ ...s, selected: [k] }))}
                channelIds={flow.channelIds}
              />
            )}
          </aside>
        </TabsContent>
        <TabsContent value="runs" className="mt-0 min-h-0 flex-1 overflow-y-auto p-4">
          <RunsView flowId={flow.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function FlowSettings({
  flowId,
  settings,
  kwText,
  readOnly,
  onKw,
  onChange,
  issues,
  onSelect,
  channelIds,
}: {
  flowId: string;
  settings: Settings;
  kwText: string;
  readOnly: boolean;
  onKw: (t: string) => void;
  onChange: (p: Partial<Settings>) => void;
  issues: FlowIssue[];
  onSelect: (key: string) => void;
  channelIds: string[];
}) {
  const channels = useQuery({
    queryKey: ['channels'],
    queryFn: () => get<{ channels: ChannelDTO[] }>('/channels'),
  });
  const [chosen, setChosen] = useState<string[]>(channelIds);
  async function setChannels(ids: string[]) {
    setChosen(ids);
    try {
      await import('@/lib/api').then(({ patch }) => patch(`/flows/${flowId}`, { channelIds: ids }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save channels');
    }
  }
  return (
    <fieldset disabled={readOnly} className="grid gap-4">
      <div className="text-sm font-semibold">Flow settings</div>
      <div className="grid gap-1.5">
        <Label htmlFor="fs-trigger">Starts when</Label>
        <Select
          value={settings.triggerType}
          onValueChange={(v) => onChange({ triggerType: v as TriggerType })}
        >
          <SelectTrigger id="fs-trigger">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="KEYWORD">A customer sends a keyword</SelectItem>
            <SelectItem value="FIRST_MESSAGE">A new customer’s first message</SelectItem>
            <SelectItem value="ANY_MESSAGE">Any message (when no flow is running)</SelectItem>
            <SelectItem value="MANUAL">Only when I start it from the inbox</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {settings.triggerType === 'KEYWORD' && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="fs-kw">Keywords (comma separated)</Label>
            <Input
              id="fs-kw"
              value={kwText}
              onChange={(e) => onKw(e.target.value)}
              placeholder="menu, price, hi"
              maxLength={600}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fs-match">Match</Label>
            <Select
              value={settings.triggerConfig.match}
              onValueChange={(v) =>
                onChange({ triggerConfig: { ...settings.triggerConfig, match: v as 'exact' | 'contains' } })
              }
            >
              <SelectTrigger id="fs-match">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="exact">The whole message is the keyword</SelectItem>
                <SelectItem value="contains">The message contains the keyword</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="fs-fallback">When a reply isn’t understood</Label>
        <Select
          value={settings.fallbackPolicy}
          onValueChange={(v) => onChange({ fallbackPolicy: v as FallbackPolicy })}
        >
          <SelectTrigger id="fs-fallback">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="reprompt">Ask again (twice), then the AI answers</SelectItem>
            <SelectItem value="ai_agent">Let the AI answer</SelectItem>
            <SelectItem value="human_handoff">Hand over to my team</SelectItem>
            <SelectItem value="ignore">Ignore and keep waiting</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label>Channels</Label>
        <p className="text-xs text-muted-foreground">None selected = all channels.</p>
        {channels.data?.channels.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={chosen.includes(c.id)}
              onCheckedChange={(v) => setChannels(v ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))}
            />
            {c.name}
          </label>
        ))}
      </div>
      <div className="grid gap-1.5">
        <Label>Checks</Label>
        {issues.length === 0 ? (
          <p className="text-xs text-success">No problems found.</p>
        ) : (
          <ul className="grid gap-1">
            {issues.map((i, k) => (
              <li key={k}>
                <button
                  type="button"
                  disabled={!i.nodeKey}
                  onClick={() => i.nodeKey && onSelect(i.nodeKey)}
                  className={`w-full rounded px-2 py-1 text-left text-xs hover:bg-surface-muted ${i.level === 'error' ? 'text-danger' : 'text-amber-800'}`}
                >
                  {i.nodeKey && <span className="font-mono">{i.nodeKey}: </span>}
                  {i.message}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Tip: select a step to edit it. Ctrl/⌘+Z undo, Ctrl/⌘+C / V copy and paste, Shift-click to select
        several.
      </p>
    </fieldset>
  );
}
