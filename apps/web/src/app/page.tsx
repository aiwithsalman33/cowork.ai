import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Hand,
  Mail,
  MessageCircle,
  Mic,
  Phone,
  Plus,
  Smartphone,
  UserPlus,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { BRAND, whatsappLink } from '@cowork/shared/brand';
import { PricingCards } from '@/components/landing/pricing-cards';
import { Logo } from '@/components/brand';
import { GoogleLogo } from '@/components/google-logos';
import { TelegramLogo, WhatsAppLogo } from '@/components/brand-logos';
import { AI_PROVIDERS } from '@/components/landing/ai-logos';
import { Button } from '@/components/ui/button';
import { LandingNav } from '@/components/landing/nav';
import { ContactForm } from '@/components/landing/contact-form';
import { cn } from '@/lib/utils';

/* ─────────────────────────────── content ─────────────────────────────── */

const channels = [
  { name: 'WhatsApp', logo: <WhatsAppLogo className="h-6 w-6" /> },
  { name: 'Telegram', logo: <TelegramLogo className="h-6 w-6" /> },
  { name: 'Google Sheets', logo: <GoogleLogo name="googlesheets" className="h-6 w-6" /> },
  { name: 'Google Calendar', logo: <GoogleLogo name="googlecalendar" className="h-6 w-6" /> },
  { name: 'Gmail', logo: <GoogleLogo name="gmail" className="h-6 w-6" /> },
  { name: 'Google Drive', logo: <GoogleLogo name="googledrive" className="h-6 w-6" /> },
];

const languages = [
  ['Tamil', 'தமிழ்'],
  ['Kannada', 'ಕನ್ನಡ'],
  ['Malayalam', 'മലയാളം'],
  ['Telugu', 'తెలుగు'],
  ['Hindi', 'हिन्दी'],
  ['English', 'English'],
];

const features: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: BookOpen,
    title: 'Answers from your knowledge',
    text: 'PDFs, price lists and Google Sheets. Live prices and stock, never made up.',
  },
  {
    icon: CalendarCheck,
    title: 'Books appointments',
    text: 'Offers free slots and books them straight into Google Calendar.',
  },
  {
    icon: UserPlus,
    title: 'Captures every lead',
    text: 'Names, numbers and needs saved to your inbox and Google Sheets.',
  },
  {
    icon: Workflow,
    title: 'Flows with buttons',
    text: 'Guided menus and questions on a visual canvas. No code.',
  },
  {
    icon: Smartphone,
    title: 'Boss Mode',
    text: 'Check today’s numbers or update a price from your own WhatsApp.',
  },
  {
    icon: Hand,
    title: 'You can step in',
    text: 'Watch every chat live and take over from the inbox any time.',
  },
];

const steps = [
  ['Teach it your business', 'Add your details, upload a price list or link a Google Sheet.'],
  ['Connect a channel', 'Link Telegram or the WhatsApp Business API in a few clicks.'],
  ['Let it answer', 'It replies, books and captures leads. You watch from the inbox.'],
];

const faqs = [
  [
    'Which languages does it understand?',
    'Tamil, Kannada, Malayalam, Telugu, Hindi, English and more — including mixes like Tanglish, Kanglish, Manglish and Hinglish. It replies in the same language and script the customer uses.',
  ],
  [
    'Can customers send voice notes?',
    'Yes. Voice notes on WhatsApp and Telegram are transcribed and answered in the language that was spoken. This uses your own Groq, OpenAI or Google Gemini key.',
  ],
  [
    'What if the AI doesn’t know an answer?',
    'It only uses what you give it. If it doesn’t know, it says the team will get back and saves the request for you.',
  ],
  [
    'What does the AI cost me?',
    'You bring your own AI key and pay the provider directly — budget models cost a few paise per chat. We never add a markup.',
  ],
  [
    'Will WhatsApp ban my number?',
    'Not with the official WhatsApp Business API, which we recommend. The QR option is unofficial — use a spare number for it.',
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
  align = 'center',
}: {
  eyebrow: string;
  title: React.ReactNode;
  sub?: string;
  align?: 'center' | 'left';
}) {
  return (
    <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#0B1A12] sm:text-[42px] sm:leading-[1.1]">
        {title}
      </h2>
      {sub && <p className="mt-4 text-base text-[#5E6E64] sm:text-lg">{sub}</p>}
    </div>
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

/** An endless, slowly scrolling row of logos (pauses on hover; still for reduced motion). */
function Marquee({
  items,
  reverse,
  duration,
}: {
  items: { name: string; logo: React.ReactNode }[];
  reverse?: boolean;
  duration: string;
}) {
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-x-14 pr-14">
      {items.map((it) => (
        <li
          key={it.name}
          className="flex items-center gap-3 whitespace-nowrap text-lg font-semibold tracking-tight text-[#5E6E64] grayscale transition hover:text-[#0B1A12] hover:grayscale-0"
        >
          {it.logo}
          {it.name}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="marquee relative flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
      <div
        className="marquee-track flex w-max"
        data-reverse={reverse || undefined}
        style={{ '--marquee-duration': duration } as React.CSSProperties}
      >
        {row(false)}
        {row(true)}
      </div>
    </div>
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

/* ─────────────────────────────── languages visual ─────────────────────────────── */

const WAVE = [6, 12, 18, 10, 22, 14, 26, 16, 9, 20, 28, 12, 18, 24, 10, 16, 8, 14, 20, 11, 6, 15, 9, 5];

function Bubble({ me, children }: { me?: boolean; children: React.ReactNode }) {
  return (
    <div className={me ? 'flex justify-end' : 'flex'}>
      <div
        className={cn(
          'max-w-[82%] rounded-2xl px-3.5 py-2 text-[14px] leading-snug',
          me
            ? 'rounded-br-sm bg-[#15803D] text-white'
            : 'rounded-bl-sm border border-[#E6EEE9] bg-white text-[#0F1F16] shadow-sm',
        )}
      >
        {children}
      </div>
    </div>
  );
}

function LanguagesVisual() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="absolute -inset-6 rounded-[40px] bg-[radial-gradient(closest-side,rgba(34,197,94,0.18),transparent)]" />
      <div className="relative rounded-[28px] border border-[#E6EEE9] bg-[#F7FAF8] p-4 shadow-[0_30px_80px_-40px_rgba(15,80,40,0.45)] sm:p-5">
        <div className="mb-4 flex items-center gap-3 border-b border-[#E6EEE9] pb-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#D3E0D8] text-xs font-semibold">
            KR
          </span>
          <div className="text-sm">
            <div className="font-semibold text-[#0F1F16]">Karthik R</div>
            <div className="text-xs text-[#5E6E64]">WhatsApp · online</div>
          </div>
          <span className="ml-auto rounded-full bg-[#ECFDF3] px-2.5 py-1 text-[11px] font-semibold text-primary">
            AI agent
          </span>
        </div>
        <div className="space-y-2.5">
          <Bubble me>Bro, intha cake eggless ah kidaikuma?</Bubble>
          <Bubble>Kidaikum! Eggless chocolate 1 kg ₹899. Order pannalama? 🎂</Bubble>
          <Bubble me>
            <span className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20">
                <Mic className="h-3.5 w-3.5" />
              </span>
              <span className="flex h-7 items-center gap-[3px]">
                {WAVE.map((h, i) => (
                  <span key={i} className="w-[3px] rounded-full bg-white/80" style={{ height: h }} />
                ))}
              </span>
              <span className="text-xs text-white/80">0:04</span>
            </span>
          </Bubble>
          <div className="flex justify-end">
            <span className="rounded-full bg-white px-2.5 py-1 text-[11px] text-[#5E6E64] ring-1 ring-[#E6EEE9]">
              Transcribed: “ನಾಳೆ ಡೆಲಿವರಿ ಇದೆಯಾ?”
            </span>
          </div>
          <Bubble>ಹೌದು! ನಾಳೆ ಬೆಳಿಗ್ಗೆ 10 ಗಂಟೆಯಿಂದ ಡೆಲಿವರಿ ಇದೆ 🚚</Bubble>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────── page ─────────────────────────────── */

const darkCta =
  'h-12 rounded-full bg-[#22C55E] px-7 text-base font-semibold text-[#052E14] shadow-[0_8px_30px_-6px_rgba(34,197,94,0.6)] hover:bg-[#4ADE80]';
const darkGhost =
  'h-12 rounded-full border-white/15 bg-white/5 px-7 text-base text-white hover:bg-white/10 hover:text-white';

export default function Home() {
  const providers = AI_PROVIDERS.map(({ name, Mark }) => ({
    name,
    logo: <Mark className="h-7 w-7" />,
  }));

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
              New · understands voice notes in your language
            </span>
            <h1 className="mt-7 font-display text-[42px] font-bold leading-[1.05] tracking-tight sm:text-6xl lg:text-[68px]">
              The AI engine behind{' '}
              <span className="bg-gradient-to-r from-[#4ADE80] via-[#22C55E] to-[#86EFAC] bg-clip-text text-transparent">
                every customer chat
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/65">
              Answers your customers on WhatsApp and Telegram in their language — text or voice — and books,
              captures and follows up for you.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button size="lg" className={darkCta} asChild>
                <Link href="/signup">
                  Start free trial <ArrowRight />
                </Link>
              </Button>
              <Button size="lg" variant="outline" className={darkGhost} asChild>
                <Link href="#contact">Book a demo</Link>
              </Button>
            </div>
            <p className="mt-6 text-sm text-white/50">7-day free trial · No credit card · Made in India</p>
          </div>
          <HeroMockup />
        </div>
      </section>

      {/* ───────── Logo strip ───────── */}
      <section className="border-b border-[#E6EEE9] bg-white py-14">
        <p className="px-4 text-center text-xs font-semibold uppercase tracking-[0.2em] text-[#8A9A90]">
          Runs on the AI you trust · works where your customers are
        </p>
        <div className="mt-9 grid gap-8">
          <Marquee items={providers} duration="40s" />
          <Marquee items={channels} duration="34s" reverse />
        </div>
      </section>

      {/* ───────── Languages & voice ───────── */}
      <section id="languages" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Languages & voice"
              title="Speaks Tamil, Kannada, Malayalam — and every mix in between"
              sub="Customers type Tanglish, send a voice note in Kannada or switch to English mid-chat. Your agent understands it and replies the same way."
            />
            <ul className="mt-7 flex flex-wrap gap-2">
              {languages.map(([en, native]) => (
                <li
                  key={en}
                  className="rounded-full border border-[#E6EEE9] bg-[#F7FAF8] px-3.5 py-1.5 text-sm text-[#26372D]"
                >
                  <span className="font-semibold">{native}</span>
                  {native !== en && <span className="ml-1.5 text-[#8A9A90]">{en}</span>}
                </li>
              ))}
            </ul>
            <ul className="mt-7 grid gap-3">
              {[
                'Understands Tanglish, Kanglish, Manglish and Hinglish',
                'Transcribes voice notes and answers in the language spoken',
                'Replies in the customer’s own script',
              ].map((t) => (
                <li key={t} className="flex gap-2.5 text-[15px] text-[#26372D]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <LanguagesVisual />
        </div>
      </section>

      {/* ───────── Features ───────── */}
      <section id="features" className="scroll-mt-20 border-y border-[#E6EEE9] bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Features"
            title="Everything your front desk does, on chat"
            sub="One AI agent for every conversation. No prompts to write, no code."
          />
          <div className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-[#E6EEE9] bg-[#E6EEE9] sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, text }) => (
              <div key={title} className="bg-white p-7 transition-colors hover:bg-[#FBFDFC]">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF3] text-primary">
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold text-[#0B1A12]">{title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#5E6E64]">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── How it works ───────── */}
      <section id="how" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading eyebrow="How it works" title="Live in three steps" />
          <ol className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-6">
            <span
              aria-hidden
              className="absolute left-[16.6%] right-[16.6%] top-6 hidden h-px bg-gradient-to-r from-transparent via-[#BBF7D0] to-transparent md:block"
            />
            {steps.map(([title, text], i) => (
              <li key={title} className="relative text-center">
                <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1A12] font-display text-lg font-bold text-[#4ADE80] shadow-lg">
                  {i + 1}
                </span>
                <h3 className="mt-6 font-display text-xl font-semibold text-[#0B1A12]">{title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-[#5E6E64]">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────── Pricing ───────── */}
      <section id="pricing" className="scroll-mt-20 border-t border-[#E6EEE9] bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Pricing"
            title="Simple plans that grow with you"
            sub="Start with a 7-day free trial. Upgrade when you’re ready. Prices in INR."
          />
          <PricingCards />
        </div>
      </section>

      {/* ───────── FAQ ───────── */}
      <section id="faq" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <SectionHeading eyebrow="FAQ" title="Questions, answered" />
          <div className="mt-12 divide-y divide-[#E6EEE9] border-y border-[#E6EEE9]">
            {faqs.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium text-[#0B1A12] [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-primary transition-transform group-open:rotate-45">
                    <Plus className="h-4 w-4" />
                  </span>
                </summary>
                <p className="mt-3 pr-10 text-[15px] leading-relaxed text-[#5E6E64]">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Contact ───────── */}
      <section id="contact" className="scroll-mt-20 border-t border-[#E6EEE9] bg-[#F7FAF8] py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <SectionHeading
              align="left"
              eyebrow="Talk to us"
              title="See it on your own number"
              sub="Tell us about your business and we’ll set up a demo on your WhatsApp."
            />
            <div className="mt-8 grid gap-2.5 text-[15px]">
              {[
                {
                  icon: MessageCircle,
                  value: `WhatsApp ${BRAND.phoneDisplay}`,
                  href: whatsappLink(`Hi ${BRAND.name} team!`),
                },
                { icon: Phone, value: BRAND.phoneDisplay, href: `tel:+91${BRAND.phone}` },
                { icon: Mail, value: BRAND.email, href: `mailto:${BRAND.email}` },
              ].map(({ icon: Icon, value, href }) => (
                <a
                  key={href}
                  href={href}
                  target={href.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="flex items-center gap-3 font-medium text-[#0B1A12] hover:text-primary"
                >
                  <Icon className="h-4 w-4 text-primary" /> {value}
                </a>
              ))}
            </div>
          </div>
          <ContactForm />
        </div>
      </section>

      {/* ───────── Final call to action ───────── */}
      <section className="bg-white px-4 py-24 sm:px-6">
        <div className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-[#06140D] px-6 py-16 text-center text-white sm:px-12 sm:py-20">
          <GridBackdrop />
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(34,197,94,0.32),transparent)]"
          />
          <h2 className="mx-auto max-w-2xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Never miss an enquiry again.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/65">
            Set up your AI agent today — free for 7 days.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" className={darkCta} asChild>
              <Link href="/signup">
                Start free trial <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="outline" className={darkGhost} asChild>
              <Link href="#contact">Book a demo</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ───────── Footer ───────── */}
      <footer className="bg-[#06140D] text-white/70">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.6fr_1fr_1.2fr]">
          <div>
            <Logo variant="light" />
            <p className="mt-4 max-w-xs text-sm text-white/55">{BRAND.tagline}.</p>
          </div>
          <nav aria-label="Product" className="grid content-start gap-2.5 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Product</span>
            {[
              ['#features', 'Features'],
              ['#languages', 'Languages & voice'],
              ['#pricing', 'Pricing'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a key={href} href={href} className="hover:text-white">
                {label}
              </a>
            ))}
            <Link href="/login" className="hover:text-white">
              Sign in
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
