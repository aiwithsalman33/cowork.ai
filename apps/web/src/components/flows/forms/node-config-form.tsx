/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/forms/node-config-form.tsx.
 * One form per node type, dispatched on the type. Every keystroke goes through the editor
 * context (undo history, autosave, live validation). Changes: our node set (questions with
 * validation incl. regex, conditions with subjects, tag contact, wait, AI/human handoff), live
 * WhatsApp/Telegram character counters and the {{variable}} picker.
 */
'use client';
import { Plus, Trash2 } from 'lucide-react';
import {
  FLOW_LIMITS,
  nodeConfigSchemas,
  type FlowIssue,
  type FlowNode,
  type NodeConfig,
} from '@cowork/shared/flows';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NextNodeRow, PickRow, TextRow, Counter } from './fields';
import { NodeIconChip, nodeBlurb, nodeLabel } from '../shared';

type Any = Record<string, unknown>;
const NONE = '__none__';

export function NodeConfigForm({
  node,
  nodes,
  issues,
  vars,
  readOnly,
  onChange,
  onDelete,
}: {
  node: FlowNode;
  nodes: FlowNode[];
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
  const next = (label = 'Then go to', field = 'next') => (
    <NextNodeRow
      label={label}
      value={(c[field] as string | null) ?? null}
      nodes={nodes}
      currentKey={node.key}
      onChange={(v) => set({ [field]: v })}
    />
  );

  const listField = node.type === 'send_buttons' ? 'buttons' : 'rows';
  const items = ((c[listField] as Any[]) ?? []) as Any[];
  const setItem = (i: number, patch: Any) =>
    set({ [listField]: items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const rules = (c.rules as Any[]) ?? [];
  const setRule = (i: number, patch: Any) =>
    set({ rules: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <fieldset disabled={readOnly} className="grid gap-5">
      <div className="flex items-start gap-3">
        <NodeIconChip type={node.type} size={36} iconSize={18} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{nodeLabel(node.type)}</div>
          <div className="text-xs text-muted-foreground">{nodeBlurb(node.type)}</div>
        </div>
        <code className="shrink-0 rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
          {node.key}
        </code>
      </div>

      {node.type === 'start' && (
        <>
          <p className="text-sm text-muted-foreground">Every run begins here. Choose the first step.</p>
          {next('First step')}
        </>
      )}

      {(node.type === 'send_message' ||
        node.type === 'send_buttons' ||
        node.type === 'send_list' ||
        node.type === 'ask_question') && (
        <TextRow
          id={id('text')}
          label={node.type === 'ask_question' ? 'Question' : 'Message'}
          value={String(c.text ?? '')}
          max={FLOW_LIMITS.text}
          rows={4}
          vars={vars}
          onChange={(text) => set({ text })}
        />
      )}

      {(node.type === 'send_buttons' || node.type === 'send_list') && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextRow
            id={id('header')}
            label="Header (optional)"
            value={String(c.headerText ?? '')}
            max={FLOW_LIMITS.headerText}
            onChange={(v) => set({ headerText: v || undefined })}
          />
          <TextRow
            id={id('footer')}
            label="Footer (optional)"
            value={String(c.footerText ?? '')}
            max={FLOW_LIMITS.footerText}
            onChange={(v) => set({ footerText: v || undefined })}
          />
        </div>
      )}

      {node.type === 'send_list' && (
        <TextRow
          id={id('button')}
          label="Menu button"
          value={String(c.button ?? '')}
          max={FLOW_LIMITS.listButton}
          onChange={(button) => set({ button })}
        />
      )}

      {(node.type === 'send_buttons' || node.type === 'send_list') && (
        <div className="grid gap-2">
          <Label>
            {node.type === 'send_buttons'
              ? `Buttons (1–${FLOW_LIMITS.buttons})`
              : `Options (1–${FLOW_LIMITS.listRows})`}
          </Label>
          {items.map((it, i) => {
            const max = node.type === 'send_buttons' ? FLOW_LIMITS.buttonTitle : FLOW_LIMITS.rowTitle;
            return (
              <div key={String(it.id)} className="grid gap-2 rounded-xl border bg-surface-muted/50 p-3">
                <div className="flex items-center gap-2">
                  <Input
                    value={String(it.title ?? '')}
                    maxLength={max}
                    onChange={(e) => setItem(i, { title: e.target.value })}
                    aria-label={`Option ${i + 1} title`}
                    className="h-9 bg-white"
                  />
                  <Counter value={String(it.title ?? '')} max={max} />
                  <IconButton
                    label="Remove option"
                    size="sm"
                    disabled={items.length <= 1}
                    onClick={() => set({ [listField]: items.filter((_, j) => j !== i) })}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
                {node.type === 'send_list' && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={String(it.description ?? '')}
                      maxLength={FLOW_LIMITS.rowDescription}
                      placeholder="Description (optional)"
                      onChange={(e) => setItem(i, { description: e.target.value || undefined })}
                      aria-label={`Option ${i + 1} description`}
                      className="h-9 bg-white"
                    />
                    <Input
                      value={String(it.section ?? '')}
                      maxLength={FLOW_LIMITS.rowTitle}
                      placeholder="Section (optional)"
                      onChange={(e) => setItem(i, { section: e.target.value || undefined })}
                      aria-label={`Option ${i + 1} section`}
                      className="h-9 bg-white"
                    />
                  </div>
                )}
                <NextNodeRow
                  label="Leads to"
                  value={(it.next as string | null) ?? null}
                  nodes={nodes}
                  currentKey={node.key}
                  onChange={(v) => setItem(i, { next: v })}
                />
              </div>
            );
          })}
          {items.length < (node.type === 'send_buttons' ? FLOW_LIMITS.buttons : FLOW_LIMITS.listRows) && (
            <Button
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() => {
                let n = items.length + 1;
                const prefix = node.type === 'send_buttons' ? 'b' : 'r';
                while (items.some((x) => x.id === `${prefix}${n}`)) n++;
                set({
                  [listField]: [
                    ...items,
                    { id: `${prefix}${n}`, title: `Option ${items.length + 1}`, next: null },
                  ],
                });
              }}
            >
              <Plus /> Add option
            </Button>
          )}
          <PickRow
            id={id('saveAs')}
            label="Save the choice in a variable"
            value={String(c.saveAs ?? NONE)}
            options={[
              [NONE, '— don’t save —'],
              ...[
                ...new Set([
                  ...(c.saveAs ? [String(c.saveAs)] : []),
                  'choice',
                  ...vars.filter(
                    (v) => !['last_choice', 'last_reply', 'contact_tags', 'name', 'phone'].includes(v),
                  ),
                ]),
              ].map((v) => [v, v] as [string, string]),
            ]}
            onChange={(v) => set({ saveAs: v === NONE ? undefined : v })}
          />
        </div>
      )}

      {node.type === 'send_message' && next()}

      {node.type === 'ask_question' && (
        <>
          <TextRow
            id={id('saveAs')}
            label="Save the answer as"
            value={String(c.saveAs ?? '')}
            max={40}
            mono
            onChange={(saveAs) => set({ saveAs })}
            hint="Use it later as {{name}} in messages and conditions."
          />
          <PickRow
            id={id('validation')}
            label="Expected answer"
            value={String(c.validation ?? 'any')}
            options={[
              ['any', 'Any text'],
              ['email', 'Email address'],
              ['phone', 'Phone number'],
              ['number', 'Number'],
              ['date', 'Date'],
              ['regex', 'Custom pattern (regex)'],
            ]}
            onChange={(validation) => set({ validation })}
          />
          {c.validation === 'regex' && (
            <TextRow
              id={id('regex')}
              label="Pattern"
              value={String(c.regex ?? '')}
              max={FLOW_LIMITS.regex}
              mono
              onChange={(regex) => set({ regex })}
              hint="Example: ^[A-Z]{3}-\d{4}$ (case-insensitive)"
            />
          )}
          <TextRow
            id={id('retry')}
            label="If the answer doesn’t match"
            value={String(c.retryText ?? '')}
            max={FLOW_LIMITS.text}
            onChange={(retryText) => set({ retryText })}
          />
          {next()}
        </>
      )}

      {node.type === 'send_media' && (
        <>
          <PickRow
            id={id('kind')}
            label="Type"
            value={String(c.kind)}
            options={[
              ['image', 'Image'],
              ['video', 'Video'],
              ['document', 'Document'],
            ]}
            onChange={(kind) => set({ kind })}
          />
          <TextRow
            id={id('url')}
            label="Public https:// link"
            value={String(c.url ?? '')}
            max={1000}
            onChange={(url) => set({ url })}
          />
          {c.kind === 'image' && typeof c.url === 'string' && c.url.startsWith('https://') && (
            <img
              src={c.url}
              alt="Preview"
              className="max-h-40 rounded-xl border object-contain"
              referrerPolicy="no-referrer"
            />
          )}
          <TextRow
            id={id('caption')}
            label="Caption"
            value={String(c.caption ?? '')}
            max={FLOW_LIMITS.text}
            rows={2}
            vars={vars}
            onChange={(caption) => set({ caption })}
          />
          {next()}
        </>
      )}

      {node.type === 'condition' && (
        <div className="grid gap-3">
          <Label>Rules (the first match wins)</Label>
          {rules.map((r, i) => {
            const subject = String(r.subject ?? 'var');
            return (
              <div key={i} className="grid gap-2 rounded-xl border bg-surface-muted/50 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <PickRow
                    id={id(`subj${i}`)}
                    label="Check"
                    value={subject}
                    options={[
                      ['var', 'A variable'],
                      ['last_reply', 'The last reply'],
                      ['contact', 'A contact field'],
                      ['tag', 'A contact tag'],
                    ]}
                    onChange={(v) =>
                      setRule(i, {
                        subject: v,
                        variable: v === 'contact' ? 'name' : v === 'var' ? (vars[0] ?? '') : '',
                      })
                    }
                  />
                  {subject === 'var' && (
                    <PickRow
                      id={id(`var${i}`)}
                      label="Variable"
                      value={String(r.variable || NONE)}
                      options={[[NONE, '— choose —'], ...vars.map((v) => [v, v] as [string, string])]}
                      onChange={(v) => setRule(i, { variable: v === NONE ? '' : v })}
                    />
                  )}
                  {subject === 'contact' && (
                    <PickRow
                      id={id(`cf${i}`)}
                      label="Field"
                      value={String(r.variable || 'name')}
                      options={[
                        ['name', 'Name'],
                        ['phone', 'Phone'],
                      ]}
                      onChange={(v) => setRule(i, { variable: v })}
                    />
                  )}
                  {subject === 'tag' && (
                    <div className="grid gap-1.5">
                      <Label htmlFor={id(`tag${i}`)}>Tag</Label>
                      <Input
                        id={id(`tag${i}`)}
                        value={String(r.variable ?? '')}
                        maxLength={FLOW_LIMITS.tag}
                        onChange={(e) => setRule(i, { variable: e.target.value, op: 'equals' })}
                        className="h-9 bg-white"
                      />
                    </div>
                  )}
                </div>
                {subject !== 'tag' && (
                  <div className="grid grid-cols-2 gap-2">
                    <PickRow
                      id={id(`op${i}`)}
                      label="Condition"
                      value={String(r.op)}
                      options={[
                        ['equals', 'is'],
                        ['not_equals', 'is not'],
                        ['contains', 'contains'],
                        ['exists', 'is present'],
                        ['not_exists', 'is absent'],
                        ['gt', 'greater than'],
                        ['lt', 'less than'],
                      ]}
                      onChange={(op) => setRule(i, { op })}
                    />
                    {!['exists', 'not_exists'].includes(String(r.op)) && (
                      <div className="grid gap-1.5">
                        <Label htmlFor={id(`val${i}`)}>Value</Label>
                        <Input
                          id={id(`val${i}`)}
                          value={String(r.value ?? '')}
                          maxLength={200}
                          onChange={(e) => setRule(i, { value: e.target.value })}
                          className="h-9 bg-white"
                        />
                      </div>
                    )}
                  </div>
                )}
                <NextNodeRow
                  label="If true, go to"
                  value={(r.next as string | null) ?? null}
                  nodes={nodes}
                  currentKey={node.key}
                  onChange={(v) => setRule(i, { next: v })}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  className="justify-self-start"
                  disabled={rules.length <= 1}
                  onClick={() => set({ rules: rules.filter((_, j) => j !== i) })}
                >
                  <Trash2 /> Remove rule
                </Button>
              </div>
            );
          })}
          {rules.length < 10 && (
            <Button
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() =>
                set({
                  rules: [
                    ...rules,
                    { subject: 'last_reply', variable: '', op: 'contains', value: '', next: null },
                  ],
                })
              }
            >
              <Plus /> Add rule
            </Button>
          )}
          {next('Otherwise (false), go to', 'elseNext')}
        </div>
      )}

      {node.type === 'set_variable' && (
        <>
          <TextRow
            id={id('var')}
            label="Variable"
            value={String(c.variable ?? '')}
            max={40}
            mono
            onChange={(variable) => set({ variable })}
          />
          <TextRow
            id={id('value')}
            label="Value"
            value={String(c.value ?? '')}
            max={FLOW_LIMITS.varValue}
            vars={vars}
            onChange={(value) => set({ value })}
          />
          {next()}
        </>
      )}

      {node.type === 'tag_contact' && (
        <>
          <PickRow
            id={id('mode')}
            label="Action"
            value={String(c.mode ?? 'add')}
            options={[
              ['add', 'Add tag'],
              ['remove', 'Remove tag'],
            ]}
            onChange={(mode) => set({ mode })}
          />
          <TextRow
            id={id('tag')}
            label="Tag"
            value={String(c.tag ?? '')}
            max={FLOW_LIMITS.tag}
            onChange={(tag) => set({ tag })}
            hint="Tags show in the inbox and on the Leads page."
          />
          {next()}
        </>
      )}

      {node.type === 'save_lead' && (
        <>
          {(['nameVar', 'phoneVar', 'emailVar'] as const).map((f) => (
            <PickRow
              key={f}
              id={id(f)}
              label={{ nameVar: 'Name from', phoneVar: 'Phone from', emailVar: 'Email from' }[f]}
              value={String(c[f] ?? NONE)}
              options={[[NONE, '— none —'], ...vars.map((v) => [v, v] as [string, string])]}
              onChange={(v) => set({ [f]: v === NONE ? undefined : v })}
            />
          ))}
          <TextRow
            id={id('notes')}
            label="Notes"
            value={String(c.notes ?? '')}
            max={500}
            vars={vars}
            onChange={(notes) => set({ notes })}
          />
          {next()}
        </>
      )}

      {node.type === 'wait' && (
        <>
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
          {next()}
        </>
      )}

      {node.type === 'ai_agent' && (
        <p className="text-sm text-muted-foreground">
          The flow ends and your AI agent answers this and later messages. It uses your AI key and counts as
          an AI reply.
        </p>
      )}

      {(node.type === 'human_handoff' || node.type === 'end') && (
        <>
          <TextRow
            id={id('text')}
            label="Last message (optional)"
            value={String(c.text ?? '')}
            max={FLOW_LIMITS.text}
            rows={3}
            vars={vars}
            onChange={(text) => set({ text })}
          />
          {node.type === 'human_handoff' && (
            <p className="text-sm text-muted-foreground">
              The AI stays quiet in this chat for 24 hours so your team can reply. Turn it back on from the
              inbox.
            </p>
          )}
        </>
      )}

      {(!parsed.success || issues.length > 0) && (
        <ul className="grid gap-1 rounded-xl bg-red-50 p-3 text-xs text-red-700">
          {!parsed.success &&
            parsed.error.issues.map((i, k) => (
              <li key={`z${k}`}>
                {i.path.join(' › ') || 'Step'}: {i.message}
              </li>
            ))}
          {issues.map((i, k) => (
            <li key={k} className={i.level === 'warning' ? 'text-amber-800' : undefined}>
              {i.message}
            </li>
          ))}
        </ul>
      )}

      {node.type !== 'start' && !readOnly && (
        <Button
          variant="ghost"
          className="justify-self-start text-red-600 hover:bg-red-50"
          onClick={onDelete}
        >
          <Trash2 /> Delete step
        </Button>
      )}
    </fieldset>
  );
}
