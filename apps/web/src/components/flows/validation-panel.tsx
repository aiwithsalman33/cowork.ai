/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/components/flows/validation-panel.tsx.
 * Every validator issue as a line; clicking one with a node selects it and centres it on the
 * canvas. Changes: bottom dock that collapses, light theme.
 */
'use client';
import { useState } from 'react';
import { ChevronDown, CircleAlert, CircleCheck } from 'lucide-react';
import type { FlowIssue } from '@cowork/shared/flows';
import { cn } from '@/lib/utils';
import { useFlowEditor } from './flow-editor-state';

export function IssueLine({ issue, onJump }: { issue: FlowIssue; onJump?: (key: string) => void }) {
  const tone = issue.level === 'error' ? 'text-red-700' : 'text-amber-800';
  const body = (
    <>
      <CircleAlert
        className={cn(
          'mt-0.5 h-3.5 w-3.5 shrink-0',
          issue.level === 'error' ? 'text-red-500' : 'text-amber-500',
        )}
      />
      <span className="min-w-0 flex-1">
        {issue.nodeKey && (
          <code className="mr-1.5 rounded bg-surface-muted px-1 py-0.5 font-mono text-[11px] text-muted-foreground">
            {issue.nodeKey}
          </code>
        )}
        {issue.message}
      </span>
    </>
  );
  if (issue.nodeKey && onJump)
    return (
      <button
        type="button"
        onClick={() => onJump(issue.nodeKey!)}
        className={cn(
          'flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-muted',
          tone,
        )}
        aria-label={`Show step ${issue.nodeKey}: ${issue.message}`}
      >
        {body}
      </button>
    );
  return <div className={cn('flex items-start gap-2 px-2 py-1.5 text-[13px]', tone)}>{body}</div>;
}

export function ValidationPanel() {
  const { issues, requestFlash } = useFlowEditor();
  const [open, setOpen] = useState(true);
  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.length - errors;
  return (
    <div className="border-t bg-white">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-4 py-2 text-[13px] font-medium"
        aria-expanded={open}
      >
        {issues.length === 0 ? (
          <>
            <CircleCheck className="h-4 w-4 text-primary" />{' '}
            <span className="text-primary">Ready to publish: no problems found</span>
          </>
        ) : (
          <>
            <CircleAlert className={cn('h-4 w-4', errors ? 'text-red-500' : 'text-amber-500')} />
            {errors ? `${errors} error${errors > 1 ? 's' : ''} to fix before publishing` : 'No errors'}
            {warnings ? (
              <span className="text-muted-foreground">
                · {warnings} warning{warnings > 1 ? 's' : ''}
              </span>
            ) : null}
          </>
        )}
        {issues.length > 0 && (
          <ChevronDown className={cn('ml-auto h-4 w-4 transition-transform', !open && '-rotate-90')} />
        )}
      </button>
      {open && issues.length > 0 && (
        <div className="max-h-36 overflow-y-auto px-2 pb-2 scrollbar-thin">
          {issues.map((i, k) => (
            <IssueLine key={k} issue={i} onJump={requestFlash} />
          ))}
        </div>
      )}
    </div>
  );
}
