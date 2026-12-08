/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/header.tsx.
 * Editor header: back, name, status, save indicator, history, layout, test, publish and the
 * On/Off switch. Changes: autosave indicator instead of a Save button, Publish creates a new
 * live version, undo/redo and tidy layout.
 */
'use client';
import Link from 'next/link';
import {
  ArrowLeft,
  FlaskConical,
  LayoutGrid,
  Loader2,
  Redo2,
  Undo2,
  Upload,
  BarChart3,
  Check,
} from 'lucide-react';
import { dagreLayout } from '@cowork/shared/flow-layout';
import { useReactFlow } from '@xyflow/react';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { StatusPill } from '@/components/ui/badge';
import { useFlowEditor } from './flow-editor-state';

export function FlowHeader({
  testing,
  onTest,
  stats,
  onStats,
}: {
  testing: boolean;
  onTest: () => void;
  stats: boolean;
  onStats: () => void;
}) {
  const ed = useFlowEditor();
  const rf = useReactFlow();
  const { meta } = ed;
  return (
    <header className="flex flex-wrap items-center gap-2 border-b bg-white px-4 py-2.5">
      <Link
        href="/flows"
        className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
        aria-label="Back to flows"
      >
        <ArrowLeft className="h-4 w-4" />
      </Link>
      <Input
        value={ed.settings.name}
        onChange={(e) => ed.setSettings({ name: e.target.value })}
        className="h-9 w-56 border-transparent text-[15px] font-semibold shadow-none hover:border-border focus:border-border"
        maxLength={80}
        disabled={ed.readOnly}
        aria-label="Flow name"
      />
      {meta.status === 'DRAFT' ? (
        <StatusPill variant="secondary">Draft</StatusPill>
      ) : meta.unpublished ? (
        <StatusPill variant="warning">Live v{meta.version} · changes not published</StatusPill>
      ) : (
        <StatusPill variant="success">Live v{meta.version}</StatusPill>
      )}
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite">
        {ed.saveState === 'saving' || ed.saveState === 'dirty' ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin" /> Saving…
          </>
        ) : ed.saveState === 'error' ? (
          <span className="text-red-600">Not saved</span>
        ) : (
          <>
            <Check className="h-3 w-3" /> Saved
          </>
        )}
      </span>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {!ed.readOnly && (
          <>
            <IconButton label="Undo (⌘Z)" size="sm" disabled={!ed.canUndo} onClick={ed.undo}>
              <Undo2 />
            </IconButton>
            <IconButton label="Redo (⇧⌘Z)" size="sm" disabled={!ed.canRedo} onClick={ed.redo}>
              <Redo2 />
            </IconButton>
            <IconButton
              label="Tidy layout"
              size="sm"
              onClick={() => {
                ed.replaceGraph(dagreLayout(ed.graph));
                window.setTimeout(
                  () => rf.fitView({ padding: 0.15, maxZoom: 1, minZoom: 0.85, duration: 300 }),
                  60,
                );
              }}
            >
              <LayoutGrid />
            </IconButton>
          </>
        )}
        <Button size="sm" variant={stats ? 'secondary' : 'ghost'} onClick={onStats} aria-pressed={stats}>
          <BarChart3 /> Stats
        </Button>
        <Button size="sm" variant={testing ? 'secondary' : 'outline'} onClick={onTest} aria-pressed={testing}>
          <FlaskConical /> Test
        </Button>
        {!ed.readOnly && (
          <Button
            size="sm"
            onClick={ed.publish}
            disabled={ed.errors > 0}
            title={ed.errors ? 'Fix the errors first' : undefined}
          >
            <Upload /> Publish
          </Button>
        )}
        <label className="ml-1 flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] font-medium">
          <Switch
            checked={meta.enabled}
            disabled={meta.status === 'DRAFT' || ed.readOnly}
            onCheckedChange={ed.setEnabled}
            aria-label="Flow on or off"
          />
          {meta.enabled ? 'On' : 'Off'}
        </label>
      </div>
    </header>
  );
}
