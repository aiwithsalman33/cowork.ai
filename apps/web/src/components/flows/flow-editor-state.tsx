/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/flow-editor-state.tsx.
 * One context for the whole editor (canvas, header, forms, validation panel, simulator), so every
 * view edits the same state. Changes: our FlowGraph, undo/redo history, 1 s debounced autosave of
 * the draft (instead of an explicit Save), Publish creates a new live version, and the On/Off switch.
 */
'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import {
  addConnectedNode,
  addNode as addNodeTo,
  commit,
  connect,
  copyNodes,
  initEditor,
  moveNodes,
  pasteNodes,
  redo as redoState,
  removeNodes,
  undo as undoState,
  updateConfig,
  type EditorState,
} from '@cowork/shared/flow-editor';
import { validateFlowForActivation } from '@cowork/shared/flow-engine';
import type { FlowDTO, FlowGraph, FlowIssue, FlowNode, NodeConfig, NodeType } from '@cowork/shared/flows';
import { ApiError, patch, post, put } from '@/lib/api';

export type Settings = Pick<
  FlowDTO,
  'name' | 'triggerType' | 'triggerConfig' | 'fallbackPolicy' | 'fallbackConfig'
>;
export type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

interface Ctx {
  flowId: string;
  graph: FlowGraph;
  settings: Settings;
  setSettings: (p: Partial<Settings>) => void;
  selected: string[];
  select: (keys: string[]) => void;
  saveState: SaveState;
  meta: { status: FlowDTO['status']; version: number; unpublished: boolean; enabled: boolean };
  issues: FlowIssue[];
  errors: number;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  addNode: (type: NodeType, position: { x: number; y: number }) => string;
  addConnected: (from: string, handle: string, type: NodeType) => string;
  connectEdge: (source: string, handle: string, target: string | null) => void;
  updateNodeConfig: (key: string, config: NodeConfig) => void;
  moveNodes: (moves: Record<string, { x: number; y: number }>, history?: boolean) => void;
  replaceGraph: (g: FlowGraph) => void;
  removeNodes: (keys: string[]) => void;
  copy: () => void;
  paste: () => void;
  publish: () => Promise<void>;
  setEnabled: (v: boolean) => Promise<void>;
  flashKey: string | null;
  requestFlash: (key: string) => void;
  readOnly: boolean;
}

const FlowEditorCtx = createContext<Ctx | null>(null);

export function useFlowEditor(): Ctx {
  const ctx = useContext(FlowEditorCtx);
  if (!ctx) throw new Error('useFlowEditor must be called inside <FlowEditorProvider>');
  return ctx;
}

export function FlowEditorProvider({
  flow,
  readOnly,
  children,
}: {
  flow: FlowDTO;
  readOnly: boolean;
  children: ReactNode;
}) {
  const [ed, setEd] = useState<EditorState>(() => initEditor(flow.draft));
  const [settings, setSettingsRaw] = useState<Settings>({
    name: flow.name,
    triggerType: flow.triggerType,
    triggerConfig: flow.triggerConfig,
    fallbackPolicy: flow.fallbackPolicy,
    fallbackConfig: flow.fallbackConfig,
  });
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [meta, setMeta] = useState({
    status: flow.status,
    version: flow.publishedVersion,
    unpublished: flow.hasUnpublishedChanges,
    enabled: flow.enabled,
  });
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const flashTimer = useRef<number | null>(null);
  const clipboard = useRef<FlowNode[]>([]);
  const firstRender = useRef(true);
  // the graph of the live version: "changes not published" = the draft differs from it
  const publishedJson = useRef<string | null>(flow.hasUnpublishedChanges ? null : JSON.stringify(flow.draft));
  const latest = useRef({ graph: ed.graph, settings });
  latest.current = { graph: ed.graph, settings };

  const issues = useMemo(() => validateFlowForActivation(settings, ed.graph), [settings, ed.graph]);
  const errors = issues.filter((i) => i.level === 'error').length;

  // 1 s debounced autosave of the draft
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (readOnly) return;
    setSaveState('dirty');
    const t = window.setTimeout(async () => {
      setSaveState('saving');
      try {
        await put(`/flows/${flow.id}`, { ...latest.current.settings, draft: latest.current.graph });
        setSaveState('saved');
        setMeta((m) => ({
          ...m,
          unpublished:
            m.status === 'PUBLISHED' && JSON.stringify(latest.current.graph) !== publishedJson.current,
        }));
      } catch (err) {
        setSaveState('error');
        toast.error(err instanceof ApiError ? err.message : 'Could not save the draft');
      }
    }, 1000);
    return () => window.clearTimeout(t);
  }, [ed.graph, settings, flow.id, readOnly]);

  // warn before leaving with unsaved edits (wacrm behaviour)
  useEffect(() => {
    if (saveState === 'saved') return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [saveState]);

  const requestFlash = useCallback((key: string) => {
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    setFlashKey(key);
    setEd((s) => ({ ...s, selected: [key] }));
    flashTimer.current = window.setTimeout(() => setFlashKey(null), 1600);
  }, []);

  const change = useCallback(
    (fn: (g: FlowGraph) => FlowGraph, selected?: string[]) => {
      if (readOnly) return;
      setEd((s) => {
        const next = commit(s, fn(s.graph));
        return selected ? { ...next, selected } : next;
      });
    },
    [readOnly],
  );

  const value: Ctx = {
    flowId: flow.id,
    graph: ed.graph,
    settings,
    setSettings: (p) => !readOnly && setSettingsRaw((s) => ({ ...s, ...p })),
    selected: ed.selected,
    select: (keys) => setEd((s) => ({ ...s, selected: keys })),
    saveState,
    meta,
    issues,
    errors,
    canUndo: ed.past.length > 0,
    canRedo: ed.future.length > 0,
    undo: () => setEd(undoState),
    redo: () => setEd(redoState),
    addNode: (type, position) => {
      const { graph, key } = addNodeTo(ed.graph, type, position);
      change(() => graph, [key]);
      return key;
    },
    addConnected: (from, handle, type) => {
      const { graph, key } = addConnectedNode(ed.graph, from, handle, type);
      change(() => graph, [key]);
      return key;
    },
    connectEdge: (source, handle, target) => change((g) => connect(g, source, handle, target)),
    updateNodeConfig: (key, config) => change((g) => updateConfig(g, key, config)),
    moveNodes: (moves, history = true) => {
      if (readOnly) return;
      setEd((s) =>
        history ? commit(s, moveNodes(s.graph, moves)) : { ...s, graph: moveNodes(s.graph, moves) },
      );
    },
    replaceGraph: (g) => change(() => g),
    removeNodes: (keys) => change((g) => removeNodes(g, keys), []),
    copy: () => {
      clipboard.current = copyNodes(ed.graph, ed.selected);
    },
    paste: () => {
      if (!clipboard.current.length) return;
      const { graph, keys } = pasteNodes(ed.graph, clipboard.current);
      change(() => graph, keys);
    },
    publish: async () => {
      try {
        await put(`/flows/${flow.id}`, { ...settings, draft: ed.graph });
        const res = await post<{ flow: FlowDTO }>(`/flows/${flow.id}/publish`);
        publishedJson.current = JSON.stringify(ed.graph);
        setMeta((m) => ({
          ...m,
          status: res.flow.status,
          version: res.flow.publishedVersion,
          unpublished: false,
        }));
        setSaveState('saved');
        toast.success(
          `Version ${res.flow.publishedVersion} is live${meta.enabled ? '' : '. Turn the flow on to use it'}.`,
        );
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Could not publish');
      }
    },
    setEnabled: async (v) => {
      try {
        await patch(`/flows/${flow.id}`, { enabled: v });
        setMeta((m) => ({ ...m, enabled: v }));
        toast.success(v ? 'Flow is on' : 'Flow is off. Running chats were stopped.');
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Could not change');
      }
    },
    flashKey,
    requestFlash,
    readOnly,
  };
  return <FlowEditorCtx.Provider value={value}>{children}</FlowEditorCtx.Provider>;
}
