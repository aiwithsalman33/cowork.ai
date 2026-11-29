/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/layout.ts.
 * Dagre auto-layout for the flow canvas. Runs once for flows whose nodes all sit at the origin,
 * and on demand from the "Tidy layout" button. Changes: works on our FlowGraph, and node sizes
 * match our 280 px cards.
 */
import Dagre from '@dagrejs/dagre';
import { deriveCanvasEdges, type FlowGraph } from './flows.js';

export const CARD_WIDTH = 280;
export const CARD_HEIGHT = 120;

export interface LayoutOptions {
  direction?: 'TB' | 'LR';
  rankSep?: number;
  nodeSep?: number;
}

/** True when no one has positioned the nodes yet (every node at 0,0). */
export function shouldAutoLayout(graph: FlowGraph): boolean {
  return graph.nodes.length > 0 && graph.nodes.every((n) => n.position.x === 0 && n.position.y === 0);
}

/** Top-left positions per node key (dagre works with centres; we translate). */
export function layoutPositions(
  graph: FlowGraph,
  sizes: Record<string, { width: number; height: number }> = {},
  opts: LayoutOptions = {},
): Map<string, { x: number; y: number }> {
  const g = new Dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: opts.direction ?? 'TB', ranksep: opts.rankSep ?? 90, nodesep: opts.nodeSep ?? 70 });
  for (const n of graph.nodes)
    g.setNode(n.key, {
      width: sizes[n.key]?.width ?? CARD_WIDTH,
      height: sizes[n.key]?.height ?? CARD_HEIGHT,
    });
  for (const e of deriveCanvasEdges(graph))
    if (g.node(e.source) && g.node(e.target)) g.setEdge(e.source, e.target);
  Dagre.layout(g);
  const out = new Map<string, { x: number; y: number }>();
  for (const n of graph.nodes) {
    const laid = g.node(n.key) as { x: number; y: number } | undefined;
    if (!laid) continue;
    const w = sizes[n.key]?.width ?? CARD_WIDTH;
    const h = sizes[n.key]?.height ?? CARD_HEIGHT;
    out.set(n.key, { x: Math.round(laid.x - w / 2), y: Math.round(laid.y - h / 2) });
  }
  return out;
}

/** The graph with every node moved to its dagre position. */
export function dagreLayout(graph: FlowGraph, opts: LayoutOptions = {}): FlowGraph {
  const pos = layoutPositions(graph, {}, opts);
  return { nodes: graph.nodes.map((n) => ({ ...n, position: pos.get(n.key) ?? n.position })) };
}
