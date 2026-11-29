import {
  NODE_DEFAULTS,
  edgesOf,
  setEdge,
  type FlowGraph,
  type FlowNode,
  type NodeConfig,
  type NodeType,
} from '@cowork/shared';

/** Editor state with undo/redo. Pure: every function returns a new state. */
export interface EditorState {
  graph: FlowGraph;
  past: FlowGraph[];
  future: FlowGraph[];
  selected: string[];
}

const HISTORY = 50;

export function initEditor(graph: FlowGraph): EditorState {
  return { graph, past: [], future: [], selected: [] };
}

/** Apply a change that should be undoable. */
export function commit(s: EditorState, graph: FlowGraph): EditorState {
  if (graph === s.graph) return s;
  return { ...s, graph, past: [...s.past, s.graph].slice(-HISTORY), future: [] };
}

export function undo(s: EditorState): EditorState {
  const prev = s.past.at(-1);
  if (!prev) return s;
  return { ...s, graph: prev, past: s.past.slice(0, -1), future: [s.graph, ...s.future] };
}

export function redo(s: EditorState): EditorState {
  const [next, ...rest] = s.future;
  if (!next) return s;
  return { ...s, graph: next, past: [...s.past, s.graph], future: rest };
}

export function uniqueKey(graph: FlowGraph, base: string): string {
  const keys = new Set(graph.nodes.map((n) => n.key));
  const clean = base.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30) || 'step';
  if (!keys.has(clean)) return clean;
  for (let i = 2; ; i++) if (!keys.has(`${clean}_${i}`)) return `${clean}_${i}`;
}

export function addNode(
  graph: FlowGraph,
  type: NodeType,
  position: { x: number; y: number },
): { graph: FlowGraph; key: string } {
  const key = uniqueKey(graph, type);
  const node = { key, type, position, config: NODE_DEFAULTS[type]() } as FlowNode;
  return { graph: { nodes: [...graph.nodes, node] }, key };
}

/** Removes nodes (never the start node) and clears edges that pointed at them. */
export function removeNodes(graph: FlowGraph, keys: string[]): FlowGraph {
  const gone = new Set(keys.filter((k) => graph.nodes.find((n) => n.key === k)?.type !== 'start'));
  if (!gone.size) return graph;
  return {
    nodes: graph.nodes
      .filter((n) => !gone.has(n.key))
      .map((n) =>
        edgesOf(n).reduce(
          (acc, e) => (e.target && gone.has(e.target) ? setEdge(acc, e.handle, null) : acc),
          n,
        ),
      ),
  };
}

export function connect(graph: FlowGraph, source: string, handle: string, target: string | null): FlowGraph {
  return { nodes: graph.nodes.map((n) => (n.key === source ? setEdge(n, handle, target) : n)) };
}

export function moveNodes(graph: FlowGraph, moves: Record<string, { x: number; y: number }>): FlowGraph {
  return { nodes: graph.nodes.map((n) => (moves[n.key] ? { ...n, position: moves[n.key]! } : n)) };
}

export function updateConfig<T extends NodeType>(
  graph: FlowGraph,
  key: string,
  config: NodeConfig<T>,
): FlowGraph {
  return { nodes: graph.nodes.map((n) => (n.key === key ? ({ ...n, config } as FlowNode) : n)) };
}

/** Copy: the selected nodes with edges to outside nodes removed. */
export function copyNodes(graph: FlowGraph, keys: string[]): FlowNode[] {
  const set = new Set(keys);
  return graph.nodes
    .filter((n) => set.has(n.key) && n.type !== 'start')
    .map((n) =>
      edgesOf(n).reduce((acc, e) => (e.target && !set.has(e.target) ? setEdge(acc, e.handle, null) : acc), n),
    );
}

/** Paste with fresh keys (edges inside the copied set are remapped) and an offset. */
export function pasteNodes(
  graph: FlowGraph,
  nodes: FlowNode[],
  offset = 40,
): { graph: FlowGraph; keys: string[] } {
  let g = graph;
  const map = new Map<string, string>();
  for (const n of nodes) {
    const k = uniqueKey(g, n.key);
    map.set(n.key, k);
    g = { nodes: [...g.nodes, { ...n, key: k }] };
  }
  const fresh = new Set(map.values());
  g = {
    nodes: g.nodes.map((n) => {
      if (!fresh.has(n.key)) return n;
      const moved = { ...n, position: { x: n.position.x + offset, y: n.position.y + offset } };
      return edgesOf(moved).reduce(
        (acc, e) => (e.target ? setEdge(acc, e.handle, map.get(e.target) ?? null) : acc),
        moved,
      );
    }),
  };
  return { graph: g, keys: [...fresh] };
}

/** Simple top-down layered layout from the start node (unreached nodes go to the bottom). */
export function autoLayout(graph: FlowGraph, dx = 280, dy = 170): FlowGraph {
  const byKey = new Map(graph.nodes.map((n) => [n.key, n]));
  const level = new Map<string, number>();
  const start = graph.nodes.find((n) => n.type === 'start');
  const queue: string[] = [];
  if (start) {
    level.set(start.key, 0);
    queue.push(start.key);
  }
  while (queue.length) {
    const k = queue.shift()!;
    for (const e of edgesOf(byKey.get(k)!))
      if (e.target && byKey.has(e.target) && !level.has(e.target)) {
        level.set(e.target, level.get(k)! + 1);
        queue.push(e.target);
      }
  }
  const maxLevel = Math.max(0, ...level.values());
  for (const n of graph.nodes) if (!level.has(n.key)) level.set(n.key, maxLevel + 1);
  const rows = new Map<number, string[]>();
  for (const n of graph.nodes) rows.set(level.get(n.key)!, [...(rows.get(level.get(n.key)!) ?? []), n.key]);
  const pos: Record<string, { x: number; y: number }> = {};
  for (const [lv, keys] of rows)
    keys.forEach((k, i) => (pos[k] = { x: (i - (keys.length - 1) / 2) * dx, y: lv * dy }));
  return moveNodes(graph, pos);
}

/** {{variables}} available in the flow (question answers, choices, set_variable, built-ins). */
export function flowVariables(graph: FlowGraph): string[] {
  const vars = new Set(['name', 'phone', 'last_choice']);
  for (const n of graph.nodes) {
    const c = n.config as Record<string, unknown>;
    if (typeof c.saveAs === 'string' && c.saveAs) vars.add(c.saveAs);
    if (n.type === 'set_variable') vars.add(c.variable as string);
  }
  return [...vars];
}
