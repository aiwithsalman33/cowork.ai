/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/flow-editor-shell.tsx.
 * Layout of the editor: header, palette, canvas, side panel and validation panel, all sharing
 * the editor context. Changes: full-bleed layout, Editor / Runs tabs, phone simulator panel,
 * flow settings (trigger, channels, priority, fallback policy) when nothing is selected.
 */
'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { GripVertical } from 'lucide-react';
import { flowVariables } from '@cowork/shared/flow-editor';
import type { FallbackPolicy, FlowDTO, TriggerType } from '@cowork/shared/flows';
import type { ChannelDTO } from '@cowork/shared/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/form-controls';
import { Switch } from '@/components/ui/switch';
import { ChannelIcon } from '@/components/channel-badge';
import { get, patch } from '@/lib/api';
import { toast } from 'sonner';
import { FlowEditorProvider, useFlowEditor } from './flow-editor-state';
import { FlowCanvas, DND_MIME, PALETTE_TYPES } from './flow-canvas';
import { FlowHeader } from './header';
import { ValidationPanel } from './validation-panel';
import { NodeConfigForm } from './forms/node-config-form';
import { PickRow } from './forms/fields';
import { Simulator } from './simulator';
import { RunsView } from './runs-view';
import { CATEGORY_LABEL, NodeIconChip, groupNodeTypesByCategory, nodeBlurb, nodeLabel } from './shared';

export function FlowEditorShell({ flow, readOnly }: { flow: FlowDTO; readOnly: boolean }) {
  return (
    <FlowEditorProvider flow={flow} readOnly={readOnly}>
      <ReactFlowProvider>
        <Shell flow={flow} />
      </ReactFlowProvider>
    </FlowEditorProvider>
  );
}

function Palette() {
  const { addNode } = useFlowEditor();
  return (
    <aside
      className="w-56 shrink-0 overflow-y-auto border-r bg-white p-3 scrollbar-thin"
      aria-label="Add a step"
    >
      <p className="mb-3 px-1 text-xs text-muted-foreground">
        Drag a step onto the canvas, or click to add it.
      </p>
      {groupNodeTypesByCategory(PALETTE_TYPES).map((g) => (
        <div key={g.id} className="mb-4">
          <div className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {CATEGORY_LABEL[g.id]}
          </div>
          {g.types.map((t) => (
            <button
              key={t}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DND_MIME, t);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onClick={() => addNode(t, { x: 40 + Math.random() * 80, y: 40 + Math.random() * 80 })}
              className="group flex w-full cursor-grab items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-surface-muted active:cursor-grabbing"
              title={nodeBlurb(t)}
            >
              <NodeIconChip type={t} size={28} iconSize={15} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{nodeLabel(t)}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{nodeBlurb(t)}</span>
              </span>
              <GripVertical className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}

function FlowSettings({ flow, channels }: { flow: FlowDTO; channels: ChannelDTO[] }) {
  const ed = useFlowEditor();
  const s = ed.settings;
  const [kw, setKw] = useState((s.triggerConfig.keywords ?? []).join(', '));
  const [chosen, setChosen] = useState<string[]>(flow.channelIds);
  const [priority, setPriority] = useState(flow.priority);
  async function save(body: Record<string, unknown>) {
    try {
      await patch(`/flows/${flow.id}`, body);
    } catch {
      toast.error('Could not save');
    }
  }
  return (
    <fieldset disabled={ed.readOnly} className="grid gap-5">
      <div>
        <div className="font-semibold">Flow settings</div>
        <div className="text-xs text-muted-foreground">Select a step on the canvas to edit it.</div>
      </div>
      <PickRow
        id="fs-trigger"
        label="Starts when"
        value={s.triggerType}
        options={[
          ['KEYWORD', 'A customer sends a keyword'],
          ['FIRST_MESSAGE', 'A new customer sends their first message'],
          ['ANY_MESSAGE', 'Any message (when no flow is running)'],
          ['MANUAL', 'Only when I start it from the inbox'],
        ]}
        onChange={(v) => ed.setSettings({ triggerType: v as TriggerType })}
      />
      {s.triggerType === 'KEYWORD' && (
        <div className="grid gap-3 rounded-xl bg-surface-muted/60 p-3">
          <div className="grid gap-1.5">
            <Label htmlFor="fs-kw">Keywords (comma separated)</Label>
            <Input
              id="fs-kw"
              value={kw}
              maxLength={600}
              placeholder="menu, price, hi"
              onChange={(e) => {
                setKw(e.target.value);
                ed.setSettings({
                  triggerConfig: {
                    ...s.triggerConfig,
                    keywords: e.target.value
                      .split(',')
                      .map((k) => k.trim())
                      .filter(Boolean)
                      .slice(0, 20),
                  },
                });
              }}
              className="bg-white"
            />
          </div>
          <PickRow
            id="fs-match"
            label="Match"
            value={s.triggerConfig.match ?? 'exact'}
            options={[
              ['exact', 'The whole message is the keyword'],
              ['contains', 'The message contains the keyword'],
            ]}
            onChange={(v) =>
              ed.setSettings({ triggerConfig: { ...s.triggerConfig, match: v as 'exact' | 'contains' } })
            }
          />
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={!!s.triggerConfig.caseSensitive}
              onCheckedChange={(v) =>
                ed.setSettings({ triggerConfig: { ...s.triggerConfig, caseSensitive: v } })
              }
            />
            Match upper/lower case exactly
          </label>
        </div>
      )}
      <div className="grid gap-2">
        <Label>Channels</Label>
        <p className="text-xs text-muted-foreground">None selected = every channel.</p>
        {channels.map((c) => (
          <label key={c.id} className="flex items-center gap-2.5 text-sm">
            <Checkbox
              checked={chosen.includes(c.id)}
              onCheckedChange={(v) => {
                const ids = v ? [...chosen, c.id] : chosen.filter((x) => x !== c.id);
                setChosen(ids);
                void save({ channelIds: ids });
              }}
            />
            <ChannelIcon type={c.type} className="h-4 w-4" />
            {c.name}
          </label>
        ))}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="fs-priority">Priority (lower runs first when several flows match)</Label>
        <Input
          id="fs-priority"
          type="number"
          min={0}
          max={1000}
          value={priority}
          onChange={(e) => setPriority(Math.min(1000, Math.max(0, Number(e.target.value) || 0)))}
          onBlur={() => save({ priority })}
        />
      </div>
      <div className="grid gap-3 rounded-xl bg-surface-muted/60 p-3">
        <PickRow
          id="fs-fallback"
          label="When a reply isn’t understood"
          value={s.fallbackPolicy}
          options={[
            ['reprompt', 'Ask again'],
            ['ai_agent', 'Let the AI answer'],
            ['human_handoff', 'Hand over to my team'],
            ['ignore', 'Ignore and keep waiting'],
          ]}
          onChange={(v) => ed.setSettings({ fallbackPolicy: v as FallbackPolicy })}
        />
        {s.fallbackPolicy === 'reprompt' && (
          <div className="grid grid-cols-2 gap-2">
            <PickRow
              id="fs-max"
              label="Ask again"
              value={String(s.fallbackConfig.maxReprompts)}
              options={[0, 1, 2, 3, 4, 5].map((n) => [String(n), `${n} time${n === 1 ? '' : 's'}`])}
              onChange={(v) =>
                ed.setSettings({ fallbackConfig: { ...s.fallbackConfig, maxReprompts: Number(v) } })
              }
            />
            <PickRow
              id="fs-exhaust"
              label="Then"
              value={s.fallbackConfig.onExhaust}
              options={[
                ['ai_agent', 'AI answers'],
                ['human_handoff', 'Hand to team'],
                ['end', 'End the flow'],
              ]}
              onChange={(v) =>
                ed.setSettings({ fallbackConfig: { ...s.fallbackConfig, onExhaust: v as 'ai_agent' } })
              }
            />
          </div>
        )}
        <PickRow
          id="fs-timeout"
          label="Stop waiting for an answer after"
          value={String(s.fallbackConfig.timeoutHours)}
          options={[1, 4, 12, 24, 48, 72].map((h) => [String(h), `${h} hours`])}
          onChange={(v) =>
            ed.setSettings({ fallbackConfig: { ...s.fallbackConfig, timeoutHours: Number(v) } })
          }
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Customers can always type “menu” to restart, “stop” to leave or “human” to reach your team.
      </p>
    </fieldset>
  );
}

function Shell({ flow }: { flow: FlowDTO }) {
  const ed = useFlowEditor();
  const [testing, setTesting] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const channels = useQuery({
    queryKey: ['channels'],
    queryFn: () => get<{ channels: ChannelDTO[] }>('/channels'),
  });
  const runs = useQuery({
    queryKey: ['flow-runs', flow.id],
    queryFn: () => get<{ nodeStats: Record<string, number> }>(`/flows/${flow.id}/runs`),
    enabled: showStats,
  });
  const vars = useMemo(() => flowVariables(ed.graph), [ed.graph]);
  const channelTypes = useMemo(() => {
    const all = channels.data?.channels ?? [];
    const picked = flow.channelIds.length ? all.filter((c) => flow.channelIds.includes(c.id)) : all;
    return [...new Set(picked.map((c) => c.type))];
  }, [channels.data, flow.channelIds]);
  const selected =
    ed.selected.length === 1 ? ed.graph.nodes.find((n) => n.key === ed.selected[0]) : undefined;

  return (
    <div className="flex h-[100dvh] flex-col bg-[#F7FAF8]">
      <FlowHeader
        testing={testing}
        onTest={() => setTesting((t) => !t)}
        stats={showStats}
        onStats={() => setShowStats((s) => !s)}
      />
      {ed.readOnly && (
        <div className="bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Editing needs a screen at least 1024 px wide. This view is read-only.
        </div>
      )}
      <Tabs defaultValue="editor" className="flex min-h-0 flex-1 flex-col">
        <TabsList variant="underline" className="bg-white px-4">
          <TabsTrigger value="editor">Editor</TabsTrigger>
          <TabsTrigger value="runs">Runs</TabsTrigger>
        </TabsList>
        <TabsContent value="editor" className="mt-0 flex min-h-0 flex-1">
          {!ed.readOnly && <Palette />}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="relative min-h-0 flex-1">
              <FlowCanvas
                activeNode={activeNode}
                stats={showStats ? (runs.data?.nodeStats ?? {}) : null}
                channelTypes={channelTypes}
              />
            </div>
            <ValidationPanel />
          </div>
          <aside
            className="w-[360px] shrink-0 overflow-y-auto border-l bg-white scrollbar-thin"
            aria-label={testing ? 'Test chat' : 'Step settings'}
          >
            {testing ? (
              <Simulator
                graph={ed.graph}
                fallback={ed.settings.fallbackPolicy}
                fallbackConfig={ed.settings.fallbackConfig}
                onActiveNode={setActiveNode}
              />
            ) : (
              <div className="p-5">
                {selected ? (
                  <NodeConfigForm
                    key={selected.key}
                    node={selected}
                    nodes={ed.graph.nodes}
                    issues={ed.issues.filter((i) => i.nodeKey === selected.key)}
                    vars={vars}
                    readOnly={ed.readOnly}
                    onChange={(config) => ed.updateNodeConfig(selected.key, config)}
                    onDelete={() => ed.removeNodes([selected.key])}
                  />
                ) : (
                  <FlowSettings flow={flow} channels={channels.data?.channels ?? []} />
                )}
              </div>
            )}
          </aside>
        </TabsContent>
        <TabsContent value="runs" className="mt-0 min-h-0 flex-1 overflow-y-auto p-6">
          <RunsView flowId={flow.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
