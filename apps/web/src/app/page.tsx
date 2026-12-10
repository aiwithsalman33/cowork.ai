import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Languages,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { BRAND, whatsappLink } from '@cowork/shared/brand';
import { PricingCards } from '@/components/landing/pricing-cards';
import { Logo } from '@/components/brand';
import { GoogleLogo } from '@/components/google-logos';
import { TelegramLogo, WhatsAppLogo } from '@/components/brand-logos';
import { Button } from '@/components/ui/button';
import { LandingNav } from '@/components/landing/nav';
import { ContactForm } from '@/components/landing/contact-form';
import { cn } from '@/lib/utils';

/* ─────────────────────────────── content ─────────────────────────────── */

const stats = [
  ['24/7', 'Replies, day and night'],
  ['15 min', 'Typical setup time'],
  ['40+', 'Ready-made skills'],
  ['7', 'AI providers supported'],
];

const tools = [
  { name: 'WhatsApp', logo: <WhatsAppLogo className="h-6 w-6" /> },
  { name: 'Telegram', logo: <TelegramLogo className="h-6 w-6" /> },
  { name: 'Google Sheets', logo: <GoogleLogo name="googlesheets" className="h-6 w-6" /> },
  { name: 'Google Calendar', logo: <GoogleLogo name="googlecalendar" className="h-6 w-6" /> },
  { name: 'Gmail', logo: <GoogleLogo name="gmail" className="h-6 w-6" /> },
  { name: 'Google Drive', logo: <GoogleLogo name="googledrive" className="h-6 w-6" /> },
];

const providers = [
  { name: 'OpenAI', models: 'GPT-4.1, GPT-5', color: 'bg-neutral-800' },
  { name: 'Anthropic', models: 'Claude Haiku, Sonnet', color: 'bg-[#c96442]' },
  { name: 'Google', models: 'Gemini Flash, Pro', color: 'bg-[#4285f4]' },
  { name: 'Groq', models: 'Llama 3.3 (fast)', color: 'bg-[#f55036]' },
  { name: 'OpenRouter', models: '200+ models', color: 'bg-[#6467f2]' },
  { name: 'DeepSeek', models: 'DeepSeek Chat', color: 'bg-[#4d6bfe]' },
  { name: 'Mistral', models: 'Small, Large', color: 'bg-[#fa520f]' },
];

const industries = [
  {
    emoji: '🍛',
    name: 'Restaurants & cloud kitchens',
    gains: ['Takes orders on WhatsApp 24/7', 'Menu & prices from your sheet'],
    chat: [
      ['me', 'Paneer butter masala available tonight?'],
      ['ai', 'Yes! Paneer Butter Masala is ₹260, ready in 25 mins. Want garlic naan with it?'],
    ],
  },
  {
    emoji: '💇',
    name: 'Salons & spas',
    gains: ['Books slots in Google Calendar', 'Reminds clients automatically'],
    chat: [
      ['me', 'Hair spa this Saturday evening?'],
      ['ai', 'Saturday we have 5:00 PM or 6:30 PM. Which suits you?'],
    ],
  },
  {
    emoji: '🩺',
    name: 'Clinics & diagnostics',
    gains: ['Books consultations 24/7', 'Shares doctor timings & fees'],
    chat: [
      ['me', 'Is Dr. Meena available tomorrow?'],
      ['ai', 'Dr. Meena has 11:00 AM and 4:30 PM free. Consultation is ₹500. Book one?'],
    ],
  },
  {
    emoji: '🏠',
    name: 'Real estate',
    gains: ['Qualifies budget & location', 'Books site visits, logs leads'],
    chat: [
      ['me', 'Looking for 2BHK near OMR under 70L'],
      ['ai', 'We have 3 options on OMR from ₹58L to ₹68L. Want a site visit this weekend?'],
    ],
  },
  {
    emoji: '🎓',
    name: 'Coaching & tuition',
    gains: ['Shares batches & fees instantly', 'Books free demo classes'],
    chat: [
      ['me', 'Class 10 maths batch timings?'],
      ['ai', 'Weekday batch 6–7:30 PM, weekend 10 AM–12 PM. Fee ₹2,500/month. Free demo?'],
    ],
  },
  {
    emoji: '🛍️',
    name: 'Retail & e-commerce',
    gains: ['Live stock from Google Sheets', 'Captures orders as leads'],
    chat: [
      ['me', 'Blue kurti size M in stock?'],
      ['ai', 'Yes! 4 left in M, ₹899 with free delivery above ₹999. COD available.'],
    ],
  },
];

const steps = [
  {
    title: 'Teach it your business',
    text: 'Add your details, upload a price list or link a Google Sheet. Pick a tone and language.',
  },
  {
    title: 'Connect a channel',
    text: 'Paste a Telegram bot token or connect the WhatsApp Business API. Add a welcome flow if you like.',
  },
  {
    title: 'Let it answer',
    text: 'Your AI agent replies, captures leads and books appointments. You watch from the inbox and step in any time.',
  },
];

const values: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: IndianRupee,
    title: 'Fair, simple pricing',
    text: 'Flat monthly plans in rupees. AI costs go straight to your provider, with no markup.',
  },
  {
    icon: Languages,
    title: 'Speaks like your customers',
    text: 'English, Hindi, Tamil, Telugu, Kannada and mixes like Hinglish. It replies the way they write.',
  },
  {
    icon: ShieldCheck,
    title: 'Your data stays yours',
    text: 'Keys encrypted at rest, Google connected through your own OAuth app, and every business isolated.',
  },
  {
    icon: Clock,
    title: 'Live in minutes',
    text: 'Templates for welcome menus, FAQs and lead capture. Most businesses go live the same day.',
  },
];

const faqs = [
  [
    'Will my customers know it’s an AI?',
    'Only if you want them to. You choose its name, tone and language — most customers simply get fast, helpful answers.',
  ],
  [
    'Can it reply in Tamil, Hindi or Hinglish?',
    'Yes. It replies in the language and script the customer uses — English, Hindi, Hinglish, Tamil, Telugu, Kannada, Malayalam and more.',
  ],
  [
    'What if the AI doesn’t know an answer?',
    'It only uses what you give it (knowledge base and sheets). If it doesn’t know, it says the team will get back and saves the request for you.',
  ],
  [
    'Will WhatsApp ban my number?',
    'Not with the official WhatsApp Business API, which we recommend. The QR option is unofficial and can get numbers banned — use a spare number for it.',
  ],
  [
    'How does Google Sheets work?',
    'You connect Google with your own Google Cloud credentials, then pick a sheet the agent reads (prices, stock) and a sheet where it saves leads.',
  ],
  [
    'What does the AI cost me?',
    'You bring your own AI key and pay the provider directly — budget models cost a few paise per chat. We never add a markup.',
  ],
  [
    'How do I get access?',
    'Sign up and sign in right away — your 7-day free trial starts instantly. After the trial, pick a paid plan.',
  ],
];

/* ─────────────────────────────── building blocks ─────────────────────────────── */

function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em]',
        dark ? 'text-[#4ADE80]' : 'text-primary',
      )}
    >
      <span className={cn('h-px w-6', dark ? 'bg-[#4ADE80]/60' : 'bg-primary/50')} aria-hidden />
      {children}
    </span>
  );
}

function SectionHeading({
  eyebrow,
  title,
  sub,
  dark,
  align = 'center',
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  dark?: boolean;
  align?: 'center' | 'left';
}) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
      <Eyebrow dark={dark}>{eyebrow}</Eyebrow>
      <h2
        className={cn(
          'mt-4 font-display text-3xl font-bold tracking-tight sm:text-[42px] sm:leading-[1.1]',
          dark ? 'text-white' : 'text-[#0B1A12]',
        )}
      >
        {title}
      </h2>
      {sub && (
        <p className={cn('mt-4 text-base sm:text-lg', dark ? 'text-white/65' : 'text-[#5E6E64]')}>{sub}</p>
      )}
    </div>
  );
}

function Check({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <li className={cn('flex gap-2.5 text-[15px]', dark ? 'text-white/80' : 'text-[#26372D]')}>
      <CheckCircle2 className={cn('mt-0.5 h-4 w-4 shrink-0', dark ? 'text-[#4ADE80]' : 'text-primary')} />
      {children}
    </li>
  );
}

/** Faint grid lines that fade out towards the edges (decoration for dark sections). */
function GridBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 [background-image:linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_75%_60%_at_50%_0%,black,transparent)]"
    />
  );
}

/* ─────────────────────────────── hero product mockup ─────────────────────────────── */

const inbox = [
  { n: 'Priya S', m: 'Can I book a site visit on Sunday?', t: '2m', ch: 'wa', active: true },
  { n: 'Arjun K', m: 'Price for the 1kg truffle cake?', t: '6m', ch: 'tg' },
  { n: 'Meena R', m: 'Booked ✅ Sat 6:30 PM', t: '14m', ch: 'wa' },
  { n: 'Rahul', m: 'Do you deliver to Velachery?', t: '21m', ch: 'wa' },
];

function HeroMockup() {
  return (
    <div className="relative mx-auto mt-16 max-w-5xl lg:mt-20" aria-hidden>
      {/* glow under the window */}
      <div className="absolute inset-x-10 -bottom-6 top-10 rounded-[40px] bg-[#22C55E]/25 blur-3xl" />

      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0E2318] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.8)] ring-1 ring-white/5">
        {/* window bar */}
        <div className="flex items-center gap-2 border-b border-white/10 bg-[#0B1C13] px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-3 hidden rounded-md bg-white/5 px-3 py-1 font-mono text-[11px] text-white/45 sm:block">
            {BRAND.url.replace('https://', '')}/conversations
          </span>
        </div>

        <div className="grid bg-white text-[13px] text-[#0F1F16] md:grid-cols-[230px_1fr] lg:grid-cols-[230px_1fr_220px]">
          {/* conversation list */}
          <div className="hidden border-r border-[#E6EEE9] md:block">
            <div className="border-b border-[#E6EEE9] px-4 py-3 text-xs font-semibold text-[#5E6E64]">
              Inbox · 4 open
            </div>
            {inbox.map((c) => (
              <div
                key={c.n}
                className={cn(
                  'flex gap-3 border-b border-[#F0F4F1] px-4 py-3',
                  c.active && 'bg-[#ECFDF3] shadow-[inset_3px_0_0_#15803D]',
                )}
              >
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D3E0D8] text-[11px] font-semibold">
                  {c.n
                    .split(' ')
                    .map((w) => w[0])
                    .join('')}
                  <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-px">
                    {c.ch === 'wa' ? (
                      <WhatsAppLogo className="h-3 w-3" />
                    ) : (
                      <TelegramLogo className="h-3 w-3" />
                    )}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2">
                    <span className="truncate font-semibold">{c.n}</span>
                    <span className="text-[11px] text-[#8A9A90]">{c.t}</span>
                  </span>
                  <span className="block truncate text-xs text-[#5E6E64]">{c.m}</span>
                </span>
              </div>
            ))}
          </div>

          {/* thread */}
          <div className="flex min-h-[340px] flex-col">
            <div className="flex items-center justify-between border-b border-[#E6EEE9] px-5 py-3">
              <div>
                <div className="font-semibold">Priya S</div>
                <div className="text-[11px] text-[#5E6E64]">WhatsApp · +91 98•• ••• 210</div>
              </div>
              <span className="flex items-center gap-1.5 rounded-full bg-[#ECFDF3] px-2.5 py-1 text-[11px] font-semibold text-primary">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> AI replying
              </span>
            </div>
            <div className="flex-1 space-y-3 bg-[#F7FAF8] px-5 py-5">
              <div className="flex justify-end">
                <p className="max-w-[78%] rounded-2xl rounded-br-sm bg-[#15803D] px-3.5 py-2 text-white">
                  Looking for a 2BHK near OMR under 70L
                </p>
              </div>
              <div className="flex">
                <p className="max-w-[82%] rounded-2xl rounded-bl-sm border border-[#E6EEE9] bg-white px-3.5 py-2 shadow-sm">
                  We have 3 options on OMR from ₹58L to ₹68L 🏡 Shall I book a site visit this weekend?
                </p>
              </div>
              <div className="flex justify-end">
                <p className="max-w-[78%] rounded-2xl rounded-br-sm bg-[#15803D] px-3.5 py-2 text-white">
                  Sunday morning works
                </p>
              </div>
              <div className="flex flex-col items-start gap-1.5">
                <p className="max-w-[82%] rounded-2xl rounded-bl-sm border border-[#E6EEE9] bg-white px-3.5 py-2 shadow-sm">
                  Site visit fixed for Sunday 11 AM ✅ I’ve shared your details with our team.
                </p>
                <span className="flex flex-wrap gap-1.5 pl-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#5E6E64] ring-1 ring-[#E6EEE9]">
                    <CalendarCheck className="h-3 w-3 text-primary" /> book_appointment
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#5E6E64] ring-1 ring-[#E6EEE9]">
                    <UserPlus className="h-3 w-3 text-primary" /> capture_lead
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* customer panel */}
          <div className="hidden border-l border-[#E6EEE9] p-4 lg:block">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#8A9A90]">Customer</div>
            <div className="mt-3 rounded-xl bg-[#F7FAF8] p-3">
              <div className="font-semibold">Priya S</div>
              <div className="mt-0.5 text-xs text-[#5E6E64]">Returning · 3rd chat</div>
            </div>
            <div className="mt-4 text-xs font-semibold uppercase tracking-wider text-[#8A9A90]">Learned</div>
            <dl className="mt-2 grid gap-1.5 text-xs">
              {[
                ['Budget', 'Under ₹70L'],
                ['Looking for', '2BHK, OMR'],
                ['Visit', 'Sun, 11 AM'],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-2 rounded-lg border border-[#E6EEE9] px-2.5 py-1.5"
                >
                  <dt className="text-[#5E6E64]">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 rounded-xl border border-dashed border-[#BBF7D0] bg-[#ECFDF3]/60 p-3 text-xs text-[#14532D]">
              Lead saved to Google Sheets
            </div>
          </div>
        </div>
      </div>

      {/* floating notifications */}
      <div className="absolute -bottom-8 -left-8 hidden w-60 rounded-2xl border border-[#E6EEE9] bg-white p-3.5 shadow-2xl xl:block">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF3] text-primary">
            <UserPlus className="h-4 w-4" />
          </span>
          <div className="text-[13px]">
            <div className="font-semibold text-[#0F1F16]">New lead captured</div>
            <div className="text-xs text-[#5E6E64]">Priya · 2BHK · OMR</div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-14 -right-8 hidden w-64 rounded-2xl border border-[#E6EEE9] bg-white p-3.5 shadow-2xl xl:block">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <CalendarCheck className="h-4 w-4" />
          </span>
          <div className="text-[13px]">
            <div className="font-semibold text-[#0F1F16]">Appointment booked</div>
            <div className="text-xs text-[#5E6E64]">Sunday 11:00 AM · Google Calendar</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────── feature visuals ─────────────────────────────── */

function VisualAgent() {
  return (
    <div className="grid gap-2.5 text-sm">
      <div className="ml-auto max-w-[75%] rounded-2xl rounded-br-sm bg-[#ECFDF3] px-3.5 py-2 text-[#14532D]">
        Kal subah open ho?
      </div>
      <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-[#E6EEE9] bg-white px-3.5 py-2">
        Haan ji! Kal subah 9 baje se open hain 😊 Kuch reserve karun?
      </div>
      <div className="ml-auto max-w-[75%] rounded-2xl rounded-br-sm bg-[#ECFDF3] px-3.5 py-2 text-[#14532D]">
        நாளை டெலிவரி இருக்கா?
      </div>
      <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-[#E6EEE9] bg-white px-3.5 py-2">
        ஆமாம்! நாளை காலை 10 மணி முதல் டெலிவரி உண்டு 🚚
      </div>
    </div>
  );
}

function VisualFlow() {
  return (
    <div className="grid gap-2">
      {[
        ['Start', 'bg-[#ECFDF3] text-[#166534] ring-[#BBF7D0]'],
        ['Buttons: Order · Menu · Talk', 'bg-violet-50 text-violet-800 ring-violet-200'],
        ['Question: your name?', 'bg-amber-50 text-amber-800 ring-amber-200'],
        ['Save lead → AI agent', 'bg-[#ECFDF3] text-[#166534] ring-[#BBF7D0]'],
      ].map(([t, c], i, all) => (
        <div key={t} className="flex flex-col items-center">
          <span className={cn('w-full rounded-xl px-3 py-2 text-center text-[13px] font-medium ring-1', c)}>
            {t}
          </span>
          {i < all.length - 1 && <span className="h-2 w-px bg-[#C9D8CF]" />}
        </div>
      ))}
    </div>
  );
}

function VisualKnowledge() {
  return (
    <div className="grid gap-2 text-[13px]">
      {[
        { icon: FileText, n: 'Menu and prices.pdf', d: 'Information' },
        { icon: FileSpreadsheet, n: 'Stock.xlsx', d: 'Products · 240 rows' },
        { icon: FileSpreadsheet, n: 'FAQ (Google Sheet)', d: 'Synced 5 min ago' },
      ].map(({ icon: Icon, n, d }) => (
        <div
          key={n}
          className="flex items-center gap-3 rounded-xl border border-[#E6EEE9] bg-white px-3 py-2.5"
        >
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate font-medium">{n}</span>
          <span className="shrink-0 text-xs text-[#5E6E64]">{d}</span>
        </div>
      ))}
    </div>
  );
}

function VisualLeads() {
  return (
    <div className="grid gap-2 text-[13px]">
      {[
        ['Ravi Kumar', 'Cake order · ₹1,299', 'New'],
        ['Anita', 'Hair spa · Sat 6:30 PM', 'Booked'],
        ['Suresh', '2BHK · OMR', 'Visit'],
      ].map(([n, d, s]) => (
        <div
          key={n}
          className="flex items-center gap-3 rounded-xl border border-[#E6EEE9] bg-white px-3 py-2.5"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[11px] font-semibold text-primary">
            {n[0]}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{n}</span>
            <span className="block truncate text-xs text-[#5E6E64]">{d}</span>
          </span>
          <span className="rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-semibold text-primary">
            {s}
          </span>
        </div>
      ))}
    </div>
  );
}

function VisualBoss() {
  return (
    <div className="grid gap-2 text-sm">
      <div className="ml-auto rounded-2xl rounded-br-sm bg-[#0B1A12] px-3.5 py-2 font-mono text-[13px] text-[#4ADE80]">
        stats
      </div>
      <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-[#E6EEE9] bg-white px-3.5 py-2">
        Today: 42 chats · 9 leads · 3 bookings 📈
      </div>
    </div>
  );
}

const features: {
  icon: LucideIcon;
  title: string;
  text: string;
  points?: string[];
  visual: React.ReactNode;
  span: string;
}[] = [
  {
    icon: Sparkles,
    title: 'An AI agent that knows your business',
    text: 'It answers in your tone and your customers’ language, from what you teach it. It remembers returning customers and hands over to you any time.',
    points: ['English, Hindi, Hinglish, Tamil, Telugu and more', 'Bring your own AI key, no markup'],
    visual: <VisualAgent />,
    span: 'lg:col-span-4',
  },
  {
    icon: Smartphone,
    title: 'Boss Mode',
    text: 'Message your own agent to check today’s numbers, add a product, update a FAQ or pause replies.',
    visual: <VisualBoss />,
    span: 'lg:col-span-2',
  },
  {
    icon: Workflow,
    title: 'Flows with buttons and lists',
    text: 'Build guided chats on a visual canvas. Test them in a phone preview, then turn them on.',
    visual: <VisualFlow />,
    span: 'lg:col-span-2',
  },
  {
    icon: BookOpen,
    title: 'Knowledge from docs and sheets',
    text: 'PDFs, Word, CSV, Excel or a Google Sheet. Live prices and stock, synced every 30 minutes.',
    visual: <VisualKnowledge />,
    span: 'lg:col-span-2',
  },
  {
    icon: UserPlus,
    title: 'Leads and appointments',
    text: 'Every enquiry becomes a lead. Bookings land in your calendar and in Google Calendar.',
    visual: <VisualLeads />,
    span: 'lg:col-span-2',
  },
];

/* ─────────────────────────────── page ─────────────────────────────── */

export default function Home() {
  return (
    <div className="min-h-dvh overflow-x-clip bg-white">
      <LandingNav />

      {/* ───────── Hero ───────── */}
      <section className="relative isolate -mt-16 overflow-hidden bg-[#06140D] pb-20 pt-32 text-white sm:pt-36">
        <GridBackdrop />
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[620px] w-[1000px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(34,197,94,0.28),transparent)]"
        />
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-white/80 backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4ADE80]" />
              7-day free trial · Made in India
            </span>
            <h1 className="mt-7 font-display text-[42px] font-bold leading-[1.05] tracking-tight sm:text-6xl lg:text-[68px]">
              The AI engine behind{' '}
              <span className="bg-gradient-to-r from-[#4ADE80] via-[#22C55E] to-[#86EFAC] bg-clip-text text-transparent">
                every customer chat
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-white/65">
              {BRAND.name} answers your customers on WhatsApp and Telegram in seconds — from your documents
              and price lists, in their language. It books appointments, captures leads and guides chats with
              menus and buttons, around the clock.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button
                size="lg"
                className="h-12 rounded-full bg-[#22C55E] px-7 text-base font-semibold text-[#052E14] shadow-[0_8px_30px_-6px_rgba(34,197,94,0.6)] hover:bg-[#4ADE80]"
                asChild
              >
                <Link href="/signup">
                  Start free trial <ArrowRight />
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 rounded-full border-white/15 bg-white/5 px-7 text-base text-white hover:bg-white/10 hover:text-white"
                asChild
              >
                <Link href="#contact">Book a demo</Link>
              </Button>
            </div>
            <ul className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-white/60">
              {['15-minute setup', 'No credit card', 'Bring your own AI key'].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <HeroMockup />
        </div>
      </section>

      {/* ───────── Works with ───────── */}
      <section className="border-b border-[#E6EEE9] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-[#8A9A90]">
            Works with the tools you already use
          </p>
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
            {tools.map((t) => (
              <li key={t.name} className="flex items-center gap-2.5 text-[15px] font-semibold text-[#26372D]">
                {t.logo} {t.name}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────── Numbers ───────── */}
      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <dl className="grid grid-cols-2 divide-[#E6EEE9] overflow-hidden rounded-3xl border border-[#E6EEE9] bg-[#F7FAF8] md:grid-cols-4 md:divide-x">
            {stats.map(([v, l]) => (
              <div key={l} className="px-6 py-8 text-center">
                <dt className="sr-only">{l}</dt>
                <dd className="font-display text-4xl font-bold tracking-tight text-[#0B1A12]">{v}</dd>
                <dd className="mt-1.5 text-sm text-[#5E6E64]">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ───────── Features (bento) ───────── */}
      <section id="features" className="scroll-mt-20 bg-white pb-24 pt-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Features"
            title="Everything your front desk does, on chat"
            sub="One AI agent for every conversation. No prompts to write, no code."
          />
          <div className="mt-14 grid gap-5 lg:grid-cols-6">
            {features.map((f) => (
              <article
                key={f.title}
                className={cn(
                  'group flex flex-col rounded-3xl border border-[#E6EEE9] bg-[#F7FAF8] p-6 transition-shadow hover:shadow-[0_24px_60px_-30px_rgba(15,80,40,0.35)] sm:p-7',
                  f.span,
                )}
              >
                <div
                  className={cn('grid gap-6', f.span === 'lg:col-span-4' && 'md:grid-cols-2 md:items-center')}
                >
                  <div>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-primary shadow-sm ring-1 ring-[#E6EEE9]">
                      <f.icon className="h-5 w-5" strokeWidth={1.75} />
                    </span>
                    <h3 className="mt-5 font-display text-xl font-semibold text-[#0B1A12]">{f.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[#5E6E64]">{f.text}</p>
                    {f.points && (
                      <ul className="mt-4 grid gap-2">
                        {f.points.map((p) => (
                          <Check key={p}>{p}</Check>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="rounded-2xl bg-white/70 p-4 ring-1 ring-[#E6EEE9]" aria-hidden>
                    {f.visual}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── How it works ───────── */}
      <section id="how" className="scroll-mt-20 border-y border-[#E6EEE9] bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="How it works"
            title="Live in three steps"
            sub="Most businesses are answering customers within 15 minutes."
          />
          <ol className="relative mt-16 grid gap-6 md:grid-cols-3">
            <span
              aria-hidden
              className="absolute left-[16.6%] right-[16.6%] top-6 hidden h-px bg-gradient-to-r from-transparent via-[#BBF7D0] to-transparent md:block"
            />
            {steps.map((s, i) => (
              <li key={s.title} className="relative text-center">
                <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1A12] font-display text-lg font-bold text-[#4ADE80] shadow-lg">
                  {i + 1}
                </span>
                <h3 className="mt-6 font-display text-xl font-semibold text-[#0B1A12]">{s.title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-[#5E6E64]">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 text-center">
            <Button size="lg" className="h-12 rounded-full px-7 text-base" asChild>
              <Link href="/signup">
                Set up your agent free <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ───────── Bring your own AI (dark band) ───────── */}
      <section className="relative isolate overflow-hidden bg-[#06140D] py-24 text-white">
        <GridBackdrop />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 top-10 -z-10 h-[460px] w-[460px] rounded-full bg-[radial-gradient(closest-side,rgba(34,197,94,0.22),transparent)]"
        />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <SectionHeading
              dark
              align="left"
              eyebrow="Bring your own AI"
              title="Your model, your key, your costs."
              sub="Connect an API key from the provider you trust. You pay them directly at their price, with no markup from us, and you can switch models any time."
            />
            <ul className="mt-7 grid gap-3">
              <Check dark>Add a fallback model so replies keep flowing if one provider is busy</Check>
              <Check dark>Groq and Google Gemini have free tiers that are perfect to start</Check>
              <Check dark>Keys are encrypted at rest; only the last 4 characters are ever shown</Check>
            </ul>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {providers.map((p) => (
              <li
                key={p.name}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur transition-colors hover:border-white/20 hover:bg-white/[0.07]"
              >
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-base font-bold text-white',
                    p.color,
                  )}
                >
                  {p.name[0]}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{p.name}</span>
                  <span className="block truncate text-xs text-white/55">{p.models}</span>
                </span>
              </li>
            ))}
            <li className="flex items-center justify-center rounded-2xl border border-dashed border-white/15 p-4 text-center text-xs text-white/50">
              Switch any time
            </li>
          </ul>
        </div>
      </section>

      {/* ───────── Use cases ───────── */}
      <section id="use-cases" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Use cases"
            title="Built for businesses that live on chat"
            sub={`See how ${BRAND.name} handles real conversations in your industry.`}
          />
          <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {industries.map((ind) => (
              <article
                key={ind.name}
                className="flex flex-col overflow-hidden rounded-3xl border border-[#E6EEE9] bg-white transition-shadow hover:shadow-[0_24px_60px_-30px_rgba(15,80,40,0.35)]"
              >
                <div className="p-6">
                  <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-[#0B1A12]">
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7FAF8] text-xl ring-1 ring-[#E6EEE9]"
                      aria-hidden
                    >
                      {ind.emoji}
                    </span>
                    {ind.name}
                  </h3>
                  <ul className="mt-4 grid gap-1.5">
                    {ind.gains.map((g) => (
                      <Check key={g}>{g}</Check>
                    ))}
                  </ul>
                </div>
                <div className="mt-auto space-y-2 border-t border-[#E6EEE9] bg-[#F7FAF8] p-4" aria-hidden>
                  {ind.chat.map(([who, text], i) => (
                    <div key={i} className={who === 'me' ? 'flex justify-end' : 'flex'}>
                      <p
                        className={cn(
                          'text-[13px]',
                          who === 'me'
                            ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-[#15803D] px-3 py-2 text-white'
                            : 'max-w-[90%] rounded-2xl rounded-bl-sm border border-[#E6EEE9] bg-white px-3 py-2',
                        )}
                      >
                        {text}
                      </p>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Why us ───────── */}
      <section className="border-t border-[#E6EEE9] bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow={`Why ${BRAND.name}`}
            title="Made for how Indian businesses sell"
            sub="Built in India for businesses that sell on WhatsApp and Telegram."
          />
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {values.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-3xl border border-[#E6EEE9] bg-white p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF3] text-primary">
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold text-[#0B1A12]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5E6E64]">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Pricing ───────── */}
      <section id="pricing" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Pricing"
            title="Simple plans that grow with you"
            sub="Start with a 7-day free trial. No card needed. Upgrade when you’re ready."
          />
          <PricingCards />
          <p className="mt-8 text-center text-sm text-[#5E6E64]">
            All plans include flows, knowledge sources, leads and appointments. Prices in INR.
          </p>
        </div>
      </section>

      {/* ───────── FAQ ───────── */}
      <section id="faq" className="scroll-mt-20 border-t border-[#E6EEE9] bg-[#F7FAF8] py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <SectionHeading align="left" eyebrow="FAQ" title="Questions, answered" />
            <p className="mt-4 text-[#5E6E64]">
              Can’t find what you’re looking for? Email{' '}
              <a
                href={`mailto:${BRAND.email}`}
                className="font-medium text-primary underline underline-offset-2"
              >
                {BRAND.email}
              </a>{' '}
              or WhatsApp {BRAND.phoneDisplay}.
            </p>
          </div>
          <div className="grid gap-3">
            {faqs.map(([q, a]) => (
              <details
                key={q}
                className="group rounded-2xl border border-[#E6EEE9] bg-white px-6 py-5 transition-colors open:border-[#BBF7D0]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-[#0B1A12] [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-primary transition-transform group-open:rotate-45">
                    <Plus className="h-4 w-4" />
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-[#5E6E64]">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Contact ───────── */}
      <section id="contact" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Talk to us"
              title="Book a demo or get setup help"
              sub={`Tell us about your business and we’ll show you ${BRAND.name} working on your own WhatsApp number. Messages reach our team directly.`}
            />
            <div className="mt-8 grid gap-3">
              {[
                {
                  icon: MessageCircle,
                  label: 'WhatsApp',
                  value: BRAND.phoneDisplay,
                  href: whatsappLink(`Hi ${BRAND.name} team!`),
                },
                { icon: Phone, label: 'Call', value: BRAND.phoneDisplay, href: `tel:+91${BRAND.phone}` },
                { icon: Mail, label: 'Email', value: BRAND.email, href: `mailto:${BRAND.email}` },
              ].map(({ icon: Icon, label, value, href }) => (
                <a
                  key={label}
                  href={href}
                  target={href.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="flex items-center gap-4 rounded-2xl border border-[#E6EEE9] bg-[#F7FAF8] p-4 transition-colors hover:border-primary/40 hover:bg-white"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-primary ring-1 ring-[#E6EEE9]">
                    <Icon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <span>
                    <span className="block text-xs text-[#5E6E64]">{label}</span>
                    <span className="block font-medium text-[#0B1A12]">{value}</span>
                  </span>
                  <ArrowRight className="ml-auto h-4 w-4 text-[#8A9A90]" />
                </a>
              ))}
            </div>
          </div>
          <ContactForm />
        </div>
      </section>

      {/* ───────── Final call to action ───────── */}
      <section className="bg-white px-4 pb-24 sm:px-6">
        <div className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-[#06140D] px-6 py-16 text-center text-white sm:px-12 sm:py-20">
          <GridBackdrop />
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(34,197,94,0.32),transparent)]"
          />
          <h2 className="mx-auto max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Give every customer an instant, accurate answer.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/65">
            Set up your AI agent today and never miss an enquiry again.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              className="h-12 rounded-full bg-[#22C55E] px-8 text-base font-semibold text-[#052E14] hover:bg-[#4ADE80]"
              asChild
            >
              <Link href="/signup">
                Start free trial <ArrowRight />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-full border-white/15 bg-white/5 px-8 text-base text-white hover:bg-white/10 hover:text-white"
              asChild
            >
              <Link href="#contact">Book a demo</Link>
            </Button>
          </div>
          <p className="mt-5 text-sm text-white/50">7-day free trial · No credit card · Cancel any time</p>
        </div>
      </section>

      {/* ───────── Footer ───────── */}
      <footer className="bg-[#06140D] text-white/70">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
          <div>
            <Logo variant="light" />
            <p className="mt-4 max-w-xs text-sm text-white/55">{BRAND.tagline}.</p>
            <div className="mt-5 flex items-center gap-3">
              <WhatsAppLogo className="h-5 w-5" />
              <TelegramLogo className="h-5 w-5" />
            </div>
          </div>
          <nav aria-label="Product" className="grid content-start gap-2.5 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Product</span>
            <a href="#features" className="hover:text-white">
              Features
            </a>
            <a href="#how" className="hover:text-white">
              How it works
            </a>
            <a href="#use-cases" className="hover:text-white">
              Use cases
            </a>
            <a href="#pricing" className="hover:text-white">
              Pricing
            </a>
            <a href="#faq" className="hover:text-white">
              FAQ
            </a>
          </nav>
          <nav aria-label="Company" className="grid content-start gap-2.5 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Company</span>
            <a href="#contact" className="hover:text-white">
              Contact
            </a>
            <Link href="/login" className="hover:text-white">
              Sign in
            </Link>
            <Link href="/signup" className="hover:text-white">
              Start free trial
            </Link>
          </nav>
          <nav aria-label="Contact" className="grid content-start gap-2.5 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">
              Get in touch
            </span>
            <a href={`mailto:${BRAND.email}`} className="flex items-center gap-2 hover:text-white">
              <Mail className="h-4 w-4" /> {BRAND.email}
            </a>
            <a href={`tel:+91${BRAND.phone}`} className="flex items-center gap-2 hover:text-white">
              <Phone className="h-4 w-4" /> {BRAND.phoneDisplay}
            </a>
            <a
              href={whatsappLink(`Hi ${BRAND.name} team!`)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-white"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp us
            </a>
          </nav>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-white/45 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>
              © {new Date().getFullYear()} {BRAND.name} · {BRAND.url.replace('https://', '')}
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/terms" className="hover:text-white">
                Terms of Service
              </Link>
              <Link href="/refund-policy" className="hover:text-white">
                Refund &amp; Cancellation
              </Link>
              <Link href="/privacy" className="hover:text-white">
                Privacy Policy
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
