'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Bot,
  KeyRound,
  MessageCircle,
  Phone,
  Search,
  Send,
  Sparkles,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/data';
import { cn } from '@/lib/utils';

type Guide = {
  id: string;
  icon: LucideIcon;
  title: string;
  summary: string;
  minutes: number;
  steps: string[];
  link?: { href: string; label: string };
  tag: string;
};

const GUIDES: Guide[] = [
  {
    id: 'flow',
    icon: Workflow,
    tag: 'Flows',
    title: 'Create your first flow',
    summary: 'Guide customers with buttons, lists and questions before the AI steps in.',
    minutes: 5,
    steps: [
      'Open Flows and press New flow. Pick a template (Welcome menu, FAQ bot, Lead capture, Appointment request) or start blank.',
      'Drag steps from the left onto the canvas, or press the + next to a button to add the next step. Click a step to edit its text on the right.',
      'Press Test to try it in the phone preview. Switch between WhatsApp and Telegram styles.',
      'Choose when it starts in Flow settings (keyword, first message, any message or manual), then press Publish and turn it On.',
      'Customers can type “menu” to restart, “stop” to leave or “human” to reach your team. Flow messages don’t use your AI key.',
    ],
    link: { href: '/flows', label: 'Open Flows' },
  },
  {
    id: 'knowledge',
    icon: BookOpen,
    tag: 'Knowledge',
    title: 'Add knowledge: documents, CSV/Excel and Google Sheets',
    summary: 'Teach your agent from files and live sheets, as information or as a product catalogue.',
    minutes: 4,
    steps: [
      'Knowledge → Add knowledge. Choose Document (PDF, DOCX, TXT, MD), Spreadsheet file (CSV or .xlsx) or Google Sheet link.',
      'For spreadsheets and sheets, choose Information (each row becomes searchable text) or Products (map the name, price, stock and SKU columns).',
      'Google Sheets can be public (“Anyone with the link”) or private through your Google connection. They sync every 30 minutes, or press Sync now.',
      'Use the Test tab to see exactly which snippets and products the AI would receive for a question.',
      'Old .xls files and scanned PDFs can’t be read: save as .xlsx/.csv or a PDF with selectable text.',
    ],
    link: { href: '/knowledge', label: 'Open Knowledge' },
  },
  {
    id: 'whatsapp',
    icon: MessageCircle,
    tag: 'Channels',
    title: 'Connect WhatsApp',
    summary: 'Use the official Business API (recommended) or link a phone by QR.',
    minutes: 10,
    steps: [
      'Integrations → Channels → WhatsApp. The Business API is official and safe for production; QR linking uses WhatsApp Web and can get a number banned.',
      'For the Business API, paste your Phone number ID, access token and app secret from Meta, then add the webhook URL shown to your Meta app.',
      'Send a message to the number to check the AI replies. Templates can be synced from Meta for messages outside the 24-hour window.',
    ],
    link: { href: '/integrations', label: 'Open Integrations' },
  },
  {
    id: 'telegram',
    icon: Send,
    tag: 'Channels',
    title: 'Connect Telegram',
    summary: 'Create a bot with BotFather and paste its token. Takes two minutes.',
    minutes: 2,
    steps: [
      'In Telegram, open @BotFather and send /newbot. Choose a name and a username ending in “bot”.',
      'Copy the token BotFather gives you and paste it in Integrations → Channels → Telegram.',
      'Message your bot. Buttons in flows show as tappable inline buttons on Telegram.',
    ],
    link: { href: '/integrations', label: 'Open Integrations' },
  },
  {
    id: 'agent',
    icon: Bot,
    tag: 'Agent',
    title: 'Set up your agent',
    summary: 'Name, tone, language and the rules it must always follow.',
    minutes: 3,
    steps: [
      'Agent → Personality: give your agent a name, pick a tone and language, and add rules it must always follow.',
      'Fill in Knowledge → Business info: hours, address, prices and common questions, written the way you would brief a new employee.',
      'The live preview on the right shows how it answers.',
    ],
    link: { href: '/agent', label: 'Open Agent' },
  },
  {
    id: 'keys',
    icon: KeyRound,
    tag: 'Agent',
    title: 'Add your AI key',
    summary: 'Bring your own key from OpenAI, Anthropic, Google, Groq and more.',
    minutes: 2,
    steps: [
      'Agent → API keys. Pick a provider, choose a model and paste your key. You pay the provider directly.',
      'Keys are encrypted and never shown again. Press Test to check it works. Add a fallback model for when the main one is busy.',
    ],
    link: { href: '/agent?tab=keys', label: 'Open API keys' },
  },
  {
    id: 'skills',
    icon: Sparkles,
    tag: 'Agent',
    title: 'Pick skills',
    summary: 'Ready-made behaviours like appointments, lead capture and refunds.',
    minutes: 2,
    steps: [
      'Agent → Skills: turn skills on or off. The Skill Store has more by industry.',
      'Appointment Scheduler books into Google Calendar when it’s connected.',
    ],
    link: { href: '/agent?tab=skills', label: 'Open Skills' },
  },
  {
    id: 'boss',
    icon: Phone,
    tag: 'Agent',
    title: 'Boss Mode',
    summary: 'Run your agent from your own WhatsApp or Telegram.',
    minutes: 2,
    steps: [
      'Add your number in Agent → Personality & Boss Mode, or link Telegram with the code shown there.',
      'Then message your agent: “stats”, “info: Closed Monday for Diwali”, “product: Mango shake ₹120”, “faq: Do you deliver? | Yes, within 5 km”, “pause”, “resume” or “help”.',
    ],
    link: { href: '/agent', label: 'Open Boss Mode' },
  },
];

export default function HelpPage() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Guide | null>(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? GUIDES.filter((g) => [g.title, g.summary, g.tag, ...g.steps].join(' ').toLowerCase().includes(t))
      : GUIDES;
  }, [q]);
  return (
    <div>
      <PageHeader title="Help" description="Short guides to get the most out of your AI co-worker." />
      <div className="relative mb-8 max-w-xl">
        <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search guides: flows, WhatsApp, CSV, Boss Mode…"
          aria-label="Search guides"
          className="h-12 w-full rounded-full border bg-white pl-12 pr-4 text-[15px] shadow-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
      {list.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((g, i) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setOpen(g)}
              className={cn(
                'group flex flex-col rounded-2xl border border-border/80 bg-white p-6 text-left transition-shadow hover:shadow-md',
                i === 0 && !q && 'sm:col-span-2 xl:col-span-1',
              )}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-tint text-primary">
                <g.icon className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <span className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {g.tag} · {g.minutes} min
              </span>
              <span className="mt-1 font-display text-lg font-semibold leading-snug">{g.title}</span>
              <span className="mt-1.5 flex-1 text-sm text-muted-foreground">{g.summary}</span>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                Read guide <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No guides match “{q}”.</p>
      )}
      <Sheet
        open={!!open}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open?.title ?? ''}
        description={open ? `${open.minutes} minute read` : undefined}
      >
        {open && (
          <div className="grid gap-6">
            <ol className="grid gap-4">
              {open.steps.map((s, i) => (
                <li key={i} className="flex gap-3 text-sm leading-relaxed">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
                    {i + 1}
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            {open.link && (
              <Link
                href={open.link.href}
                className="inline-flex items-center gap-1 justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover"
              >
                {open.link.label} <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
