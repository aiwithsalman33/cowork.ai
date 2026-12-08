'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Search } from 'lucide-react';
import type { NavItem } from './app-shell';

// cmdk and the dialog load on the first ⌘K or search click, not with every app page (F4)
const loadDialog = () => import('./command-palette-dialog');
const CommandPaletteDialog = dynamic(() => loadDialog().then((m) => m.CommandPaletteDialog), {
  ssr: false,
});

/** ⌘K / Ctrl+K: jump to any page in the sidebar. */
export function CommandPalette({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  // mounted from the first open on, so it keeps its state (and closing animation) afterwards
  const [used, setUsed] = useState(false);
  const show = () => {
    setUsed(true);
    setOpen(true);
  };
  const warm = () => void loadDialog();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setUsed(true);
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <button
        onClick={show}
        onPointerEnter={warm}
        onFocus={warm}
        className="hidden h-9 w-56 cursor-pointer items-center gap-2 rounded-lg border bg-surface-muted px-3 text-sm text-muted-foreground transition-colors hover:border-border-strong md:flex"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left">Search…</span>
        <kbd className="rounded border bg-surface px-1.5 font-mono text-[10px]">⌘K</kbd>
      </button>
      <button
        onClick={show}
        onPointerDown={warm}
        aria-label="Search"
        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-muted md:hidden"
      >
        <Search className="h-4 w-4" />
      </button>
      {used && <CommandPaletteDialog items={items} open={open} onOpenChange={setOpen} />}
    </>
  );
}
