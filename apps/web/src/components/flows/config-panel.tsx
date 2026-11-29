'use client';
import { useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  FLOW_LIMITS,
  NODE_LABELS,
  nodeConfigSchemas,
  type FlowNode,
  type FlowIssue,
  type NodeConfig,
} from '@cowork/shared';
import { Button, IconButton } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Any = Record<string, unknown>;

function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className={`text-[11px] ${value.length > max ? 'text-danger' : 'text-muted-foreground'}`}>
      {value.length}/{max}
    </span>
  );
}

function TextField({
  label,
  value,
  max,
  onChange,
  multiline,
  vars,
  id,
}: {
  label: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
  multiline?: boolean;
  vars?: string[];
  id: string;
}) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const insert = (v: string) => {
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    onChange(`${value.slice(0, at)}{{${v}}}${value.slice(at)}`);
  };
  const Comp = multiline ? Textarea : Input;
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
        className={multiline ? 'min-h-24' : undefined}
      />
      {vars && vars.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {vars.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => insert(v)}
              className="rounded border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] hover:border-primary"
              aria-label={`Insert variable ${v}`}
            >
              {`{{${v}}}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Pick({
  label,
  value,
  options,
  onChange,
  id,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  id: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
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

const NONE = '__none__';

export function ConfigPanel({
  node,
  issues,
  vars,
  readOnly,
  onChange,
  onDelete,
}: {
  node: FlowNode;
  issues: FlowIssue[];
  vars: string[];
  readOnly?: boolean;
  onChange: (config: NodeConfig) => void;
  onDelete: () => void;
}) {
  const c = node.config as Any;
  const set = (patch: Any) => onChange({ ...c, ...patch } as NodeConfig);
  const id = (f: string) => `cfg-${node.key}-${f}`;
  const parsed = nodeConfigSchemas[node.type].safeParse(c);
  const varOptions: [string, string][] = [[NONE, '— none —'], ...vars.map((v) => [v, v] as [string, string])];

  const items = (field: 'buttons' | 'rows') => (c[field] as Any[]) ?? [];
  const setItem = (field: 'buttons' | 'rows', i: number, patch: Any) =>
    set({ [field]: items(field).map((it, j) => (j === i ? { ...it, ...patch } : it)) });

  return (
    <fieldset disabled={readOnly} className="grid gap-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold">{NODE_LABELS[node.type]}</div>
          <div className="font-mono text-[11px] text-muted-foreground">{node.key}</div>
        </div>
        {node.type !== 'start' && !readOnly && (
          <IconButton label="Delete step" size="sm" onClick={onDelete}>
            <Trash2 />
          </IconButton>
        )}
      </div>

      {'text' in c && node.type !== 'end' && node.type !== 'human_handoff' && (
        <TextField
          id={id('text')}
          label="Message"
          value={String(c.text ?? '')}
          max={FLOW_LIMITS.text}
          multiline
          vars={vars}
          onChange={(text) => set({ text })}
        />
      )}
      {(node.type === 'end' || node.type === 'human_handoff') && (
        <TextField
          id={id('text')}
          label="Last message (optional)"
          value={String(c.text ?? '')}
          max={FLOW_LIMITS.text}
          multiline
          vars={vars}
          onChange={(text) => set({ text })}
        />
      )}

      {(node.type === 'send_buttons' || node.type === 'send_list') && (
        <div className="grid gap-2">
          {node.type === 'send_list' && (
            <TextField
              id={id('button')}
              label="Menu button label"
              value={String(c.button ?? '')}
              max={FLOW_LIMITS.listButton}
              onChange={(button) => set({ button })}
            />
          )}
          <Label>
            {node.type === 'send_buttons'
              ? `Buttons (max ${FLOW_LIMITS.buttons})`
              : `Rows (max ${FLOW_LIMITS.listRows})`}
          </Label>
          {items(node.type === 'send_buttons' ? 'buttons' : 'rows').map((it, i) => {
            const field = node.type === 'send_buttons' ? 'buttons' : 'rows';
            const max = field === 'buttons' ? FLOW_LIMITS.buttonTitle : FLOW_LIMITS.rowTitle;
            return (
              <div key={String(it.id)} className="grid gap-1 rounded-lg border p-2">
                <div className="flex items-center gap-2">
                  <Input
                    value={String(it.title ?? '')}
                    maxLength={max}
                    onChange={(e) => setItem(field, i, { title: e.target.value })}
                    aria-label={`Option ${i + 1} title`}
                  />
                  <Counter value={String(it.title ?? '')} max={max} />
                  <IconButton
                    label="Remove option"
                    size="sm"
                    disabled={items(field).length <= 1}
                    onClick={() => set({ [field]: items(field).filter((_, j) => j !== i) })}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
                {field === 'rows' && (
                  <Input
                    value={String(it.description ?? '')}
                    maxLength={FLOW_LIMITS.rowDescription}
                    placeholder="Description (optional)"
                    onChange={(e) => setItem(field, i, { description: e.target.value || undefined })}
                    aria-label={`Option ${i + 1} description`}
                  />
                )}
              </div>
            );
          })}
          {items(node.type === 'send_buttons' ? 'buttons' : 'rows').length <
            (node.type === 'send_buttons' ? FLOW_LIMITS.buttons : FLOW_LIMITS.listRows) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const field = node.type === 'send_buttons' ? 'buttons' : 'rows';
                const n = items(field).length + 1;
                let nid = `${field === 'buttons' ? 'b' : 'r'}${n}`;
                while (items(field).some((x) => x.id === nid)) nid += 'x';
                set({ [field]: [...items(field), { id: nid, title: `Option ${n}`, next: null }] });
              }}
            >
              <Plus /> Add option
            </Button>
          )}
          <Pick
            id={id('saveAs')}
            label="Save the choice as"
            value={String(c.saveAs ?? NONE)}
            options={[
              [NONE, '— don’t save —'],
              ...vars.filter((v) => v !== 'last_choice').map((v) => [v, v] as [string, string]),
            ]}
            onChange={(v) => set({ saveAs: v === NONE ? undefined : v })}
          />
          <Input
            placeholder="…or a new variable name"
            maxLength={40}
            onBlur={(e) => e.target.value && set({ saveAs: e.target.value.trim() })}
            aria-label="New variable name"
          />
        </div>
      )}

      {node.type === 'ask_question' && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor={id('saveAs')}>Save the answer as</Label>
            <Input
              id={id('saveAs')}
              value={String(c.saveAs ?? '')}
              maxLength={40}
              onChange={(e) => set({ saveAs: e.target.value })}
              className="font-mono"
            />
          </div>
          <Pick
            id={id('validation')}
            label="Expected answer"
            value={String(c.validation)}
            options={[
              ['any', 'Any text'],
              ['number', 'Number'],
              ['email', 'Email'],
              ['phone', 'Phone number'],
              ['date', 'Date'],
            ]}
            onChange={(validation) => set({ validation })}
          />
          <TextField
            id={id('retry')}
            label="If the answer is not valid"
            value={String(c.retryText ?? '')}
            max={FLOW_LIMITS.text}
            onChange={(retryText) => set({ retryText })}
          />
        </>
      )}

      {node.type === 'send_media' && (
        <>
          <Pick
            id={id('kind')}
            label="Type"
            value={String(c.kind)}
            options={[
              ['image', 'Image'],
              ['document', 'Document'],
              ['video', 'Video'],
            ]}
            onChange={(kind) => set({ kind })}
          />
          <div className="grid gap-1.5">
            <Label htmlFor={id('url')}>Public https:// link</Label>
            <Input
              id={id('url')}
              value={String(c.url ?? '')}
              maxLength={1000}
              onChange={(e) => set({ url: e.target.value })}
            />
          </div>
          <TextField
            id={id('caption')}
            label="Caption"
            value={String(c.caption ?? '')}
            max={FLOW_LIMITS.text}
            vars={vars}
            onChange={(caption) => set({ caption })}
          />
        </>
      )}

      {node.type === 'condition' && (
        <div className="grid gap-2">
          <Label>Rules (first match wins)</Label>
          {(c.rules as Any[]).map((r, i) => (
            <div key={i} className="grid gap-1 rounded-lg border p-2">
              <div className="grid grid-cols-2 gap-1">
                <Select
                  value={String(r.variable)}
                  onValueChange={(v) =>
                    set({ rules: (c.rules as Any[]).map((x, j) => (j === i ? { ...x, variable: v } : x)) })
                  }
                >
                  <SelectTrigger aria-label="Variable">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...new Set([String(r.variable), ...vars])].map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={String(r.op)}
                  onValueChange={(op) =>
                    set({ rules: (c.rules as Any[]).map((x, j) => (j === i ? { ...x, op } : x)) })
                  }
                >
                  <SelectTrigger aria-label="Operator">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      ['equals', 'is'],
                      ['not_equals', 'is not'],
                      ['contains', 'contains'],
                      ['gt', '>'],
                      ['lt', '<'],
                      ['exists', 'is set'],
                      ['not_exists', 'is empty'],
                    ].map(([v, l]) => (
                      <SelectItem key={v} value={v!}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {r.op !== 'exists' && r.op !== 'not_exists' && (
                <Input
                  value={String(r.value ?? '')}
                  maxLength={200}
                  onChange={(e) =>
                    set({
                      rules: (c.rules as Any[]).map((x, j) =>
                        j === i ? { ...x, value: e.target.value } : x,
                      ),
                    })
                  }
                  aria-label="Value"
                />
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={(c.rules as Any[]).length <= 1}
                onClick={() => set({ rules: (c.rules as Any[]).filter((_, j) => j !== i) })}
              >
                <Trash2 /> Remove rule
              </Button>
            </div>
          ))}
          {(c.rules as Any[]).length < 10 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                set({
                  rules: [
                    ...(c.rules as Any[]),
                    { variable: vars[0] ?? 'name', op: 'equals', value: '', next: null },
                  ],
                })
              }
            >
              <Plus /> Add rule
            </Button>
          )}
        </div>
      )}

      {node.type === 'set_variable' && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor={id('var')}>Variable</Label>
            <Input
              id={id('var')}
              value={String(c.variable ?? '')}
              maxLength={40}
              onChange={(e) => set({ variable: e.target.value })}
              className="font-mono"
            />
          </div>
          <TextField
            id={id('value')}
            label="Value"
            value={String(c.value ?? '')}
            max={FLOW_LIMITS.varValue}
            vars={vars}
            onChange={(value) => set({ value })}
          />
        </>
      )}

      {node.type === 'save_lead' && (
        <>
          {(['nameVar', 'phoneVar', 'emailVar'] as const).map((f) => (
            <Pick
              key={f}
              id={id(f)}
              label={{ nameVar: 'Name from', phoneVar: 'Phone from', emailVar: 'Email from' }[f]}
              value={String(c[f] ?? NONE)}
              options={varOptions}
              onChange={(v) => set({ [f]: v === NONE ? undefined : v })}
            />
          ))}
          <TextField
            id={id('notes')}
            label="Notes"
            value={String(c.notes ?? '')}
            max={500}
            vars={vars}
            onChange={(notes) => set({ notes })}
          />
        </>
      )}

      {node.type === 'ai_agent' && (
        <p className="text-sm text-muted-foreground">
          The flow ends and your AI agent answers this and later messages (uses your AI key and counts as an
          AI reply).
        </p>
      )}
      {node.type === 'human_handoff' && (
        <p className="text-sm text-muted-foreground">
          The flow ends and the AI stays quiet in this chat for 24 hours so your team can reply.
        </p>
      )}

      {node.type === 'wait' && (
        <div className="grid gap-1.5">
          <Label htmlFor={id('minutes')}>Wait (minutes, 1–1440)</Label>
          <Input
            id={id('minutes')}
            type="number"
            min={1}
            max={1440}
            value={Number(c.minutes)}
            onChange={(e) =>
              set({ minutes: Math.min(1440, Math.max(1, Math.round(Number(e.target.value) || 1))) })
            }
          />
        </div>
      )}

      {(!parsed.success || issues.length > 0) && (
        <ul className="grid gap-1 rounded-lg bg-red-50 p-3 text-xs text-danger">
          {!parsed.success &&
            parsed.error.issues.map((i, k) => (
              <li key={`z${k}`}>
                {i.path.join('.')}: {i.message}
              </li>
            ))}
          {issues.map((i, k) => (
            <li key={k} className={i.level === 'warning' ? 'text-amber-800' : undefined}>
              {i.message}
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
