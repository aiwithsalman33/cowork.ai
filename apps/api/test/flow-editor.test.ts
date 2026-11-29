import { describe, expect, it } from 'vitest';
import { FLOW_TEMPLATES, edgesOf, validateFlow, type FlowGraph } from '@cowork/shared';
import {
  addNode,
  autoLayout,
  commit,
  connect,
  copyNodes,
  flowVariables,
  initEditor,
  pasteNodes,
  redo,
  removeNodes,
  undo,
  updateConfig,
} from '../../web/src/lib/flow-editor.js';

const tpl = (id: string): FlowGraph => structuredClone(FLOW_TEMPLATES.find((t) => t.id === id)!.graph);

describe('flow editor state', () => {
  it('adds nodes with unique keys and connects edges', () => {
    let g = tpl('lead_capture');
    const a = addNode(g, 'send_message', { x: 0, y: 0 });
    const b = addNode(a.graph, 'send_message', { x: 0, y: 0 });
    expect(a.key).toBe('send_message');
    expect(b.key).toBe('send_message_2');
    g = connect(b.graph, 'bye', 'next', 'x'); // end has no edges: no-op on config shape
    g = connect(g, 'send_message', 'next', 'send_message_2');
    expect(edgesOf(g.nodes.find((n) => n.key === 'send_message')!)[0]!.target).toBe('send_message_2');
  });

  it('removing a node clears edges to it and never removes start', () => {
    const g = removeNodes(tpl('lead_capture'), ['ask_phone', 'start']);
    expect(g.nodes.map((n) => n.key)).toContain('start');
    expect(g.nodes.find((n) => n.key === 'ask_phone')).toBeUndefined();
    expect(edgesOf(g.nodes.find((n) => n.key === 'ask_name')!)[0]!.target).toBeNull();
  });

  it('undo / redo walk the history, and a new commit clears redo', () => {
    let s = initEditor(tpl('faq_menu'));
    const original = s.graph;
    s = commit(s, addNode(s.graph, 'wait', { x: 0, y: 0 }).graph);
    s = commit(s, updateConfig(s.graph, 'wait', { minutes: 5, next: null }));
    expect(s.past).toHaveLength(2);
    s = undo(undo(s));
    expect(s.graph).toBe(original);
    s = redo(s);
    expect(s.graph.nodes.some((n) => n.key === 'wait')).toBe(true);
    s = commit(s, removeNodes(s.graph, ['wait']));
    expect(s.future).toHaveLength(0);
    expect(undo(initEditor(original))).toEqual(initEditor(original));
  });

  it('copy / paste remaps internal edges, drops outside edges and offsets positions', () => {
    const g = tpl('lead_capture');
    const copied = copyNodes(g, ['ask_name', 'ask_phone', 'start']);
    expect(copied.map((n) => n.key)).toEqual(['ask_name', 'ask_phone']);
    expect(edgesOf(copied[1]!)[0]!.target).toBeNull(); // pointed at "lead", outside the copy
    const { graph, keys } = pasteNodes(g, copied);
    expect(keys).toEqual(['ask_name_2', 'ask_phone_2']);
    const pasted = graph.nodes.find((n) => n.key === 'ask_name_2')!;
    expect(edgesOf(pasted)[0]!.target).toBe('ask_phone_2');
    expect(pasted.position.x).toBe(g.nodes.find((n) => n.key === 'ask_name')!.position.x + 40);
    // pasted copies reuse question variable names: the validator reports it
    expect(validateFlow(graph).some((i) => /already saved/.test(i.message))).toBe(true);
  });

  it('auto-layout places levels top-down and lists variables', () => {
    const g = autoLayout(tpl('welcome_menu'));
    const y = (k: string) => g.nodes.find((n) => n.key === k)!.position.y;
    expect(y('start')).toBeLessThan(y('menu'));
    expect(y('menu')).toBeLessThan(y('hours'));
    expect(flowVariables(tpl('lead_capture'))).toEqual(
      expect.arrayContaining(['name', 'phone', 'last_choice']),
    );
    expect(flowVariables(tpl('appointment_request'))).toEqual(expect.arrayContaining(['day', 'slot']));
  });
});
