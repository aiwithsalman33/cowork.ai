/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/forms/fields.tsx.
 * Small form primitives for the node panel: text rows with live character counters and a
 * {{variable}} picker, and the "next step" picker. Changes: counters, variable chips, our types.
 */
'use client';
import { useRef } from 'react';
import type { FlowNode } from '@cowork/shared/flows';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { NodeIconChip, nodeLabel } from '../shared';

export function Counter({ value, max }: { value: string; max: number }) {
  const over = value.length > max;
  return (
    <span
      className={`tabular text-[11px] ${over ? 'font-semibold text-red-600' : value.length > max * 0.9 ? 'text-amber-700' : 'text-muted-foreground'}`}
    >
      {value.length}/{max}
    </span>
  );
}

export function TextRow({
  id,
  label,
  value,
  max,
  onChange,
  rows = 1,
  vars,
  hint,
  mono,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
  rows?: number;
  vars?: string[];
  hint?: string;
  mono?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const insert = (v: string) => {
    const at = ref.current?.selectionStart ?? value.length;
    onChange(`${value.slice(0, at)}{{${v}}}${value.slice(at)}`);
    window.setTimeout(() => ref.current?.focus(), 0);
  };
  const Comp = rows > 1 ? Textarea : Input;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        <Counter value={value} max={max} />
      </div>
      <Comp
        id={id}
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={max}
        className={`${rows > 1 ? 'min-h-24' : ''} ${mono ? 'font-mono' : ''}`}
        {...(rows > 1 ? { rows } : {})}
      />
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      {vars && vars.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label="Insert a variable">
          {vars.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => insert(v)}
              className="rounded-md border bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              {`{{${v}}}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const NONE = '__none__';

/** wacrm's NodeKeySelect: pick the step a slot leads to. */
export function NextNodeRow({
  label,
  value,
  nodes,
  currentKey,
  onChange,
}: {
  label: string;
  value: string | null;
  nodes: FlowNode[];
  currentKey: string;
  onChange: (v: string | null) => void;
}) {
  const options = nodes.filter((n) => n.key !== currentKey && n.type !== 'start');
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
        <SelectTrigger className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>— not connected (flow ends) —</SelectItem>
          {options.map((n) => (
            <SelectItem key={n.key} value={n.key}>
              <span className="inline-flex items-center gap-2">
                <NodeIconChip type={n.type} size={18} iconSize={11} className="rounded" />
                {nodeLabel(n.type)} · <span className="font-mono text-xs">{n.key}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PickRow({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
