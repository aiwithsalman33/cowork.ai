import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  UserPlus,
  Workflow,
  CheckCircle2,
  Flag,
  IndianRupee,
  Languages,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { BRAND, whatsappLink } from '@cowork/shared';
import { PricingCards } from '@/components/landing/pricing-cards';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { LandingNav } from '@/components/landing/nav';
import { ContactForm } from '@/components/landing/contact-form';

const stats = [
  ['40+', 'AI skills'],
  ['7', 'AI providers'],
  ['15 min', 'setup'],
  ['24/7', 'availability'],
];

const providers = [
  { name: 'OpenAI', models: 'GPT-4.1, GPT-5', color: 'bg-neutral-900' },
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
    name: 'Restaurant & Cloud Kitchen',
    tint: 'from-green-50 to-white border-green-200',
    pains: ['Orders missed during rush hour', 'Same menu questions all day'],
    gains: ['Takes orders on WhatsApp 24/7', 'Menu & prices from your sheet'],
    chat: [
      ['me', 'Paneer butter masala available tonight?'],
      ['ai', 'Yes! Paneer Butter Masala is ₹260, ready in 25 mins. Want garlic naan with it?'],
      ['me', '2 naan, deliver to Anna Nagar'],
      ['ai', 'Done ✅ ₹340 total, arriving by 8:15 PM. Your name please?'],
    ],
  },
  {
    emoji: '💇',
    name: 'Salon & Spa',
    tint: 'from-pink-50 to-white border-pink-200',
    pains: ['Calls while you’re with a client', 'Double bookings'],
    gains: ['Books slots in Google Calendar', 'Reminds clients automatically'],
    chat: [
      ['me', 'Hair spa this Saturday evening?'],
      ['ai', 'Saturday we have 5:00 PM or 6:30 PM. Which suits you?'],
      ['me', '6:30 please'],
      ['ai', 'Booked ✨ Hair spa, Sat 6:30 PM (₹1,200). See you!'],
    ],
  },
  {
    emoji: '🩺',
    name: 'Clinic & Diagnostics',
    tint: 'from-sky-50 to-white border-sky-200',
    pains: ['Reception lines always busy', 'Repeated timing & fee questions'],
    gains: ['Books consultations 24/7', 'Shares doctor timings & fees'],
    chat: [
      ['me', 'Is Dr. Meena available tomorrow?'],
      ['ai', 'Dr. Meena has 11:00 AM and 4:30 PM free. Consultation is ₹500. Book one?'],
      ['me', '4:30 for my father'],
      ['ai', 'Confirmed for 4:30 PM ✅ Please share the patient’s name and age.'],
    ],
  },
  {
    emoji: '🏠',
    name: 'Real Estate',
    tint: 'from-green-50 to-white border-green-200',
    pains: ['Leads enquire and vanish', 'Site visits planned on paper'],
    gains: ['Qualifies budget & location', 'Books site visits, logs leads'],
    chat: [
      ['me', 'Looking for 2BHK near OMR under 70L'],
      ['ai', 'We have 3 options on OMR from ₹58L to ₹68L. Want a site visit this weekend?'],
      ['me', 'Sunday morning'],
      ['ai', 'Site visit fixed for Sunday 11 AM 🏡 I’ve shared your details with our agent.'],
    ],
  },
  {
    emoji: '🎓',
    name: 'Coaching & Tuition',
    tint: 'from-violet-50 to-white border-violet-200',
    pains: ['Parents asking fees again and again', 'Demo classes not followed up'],
    gains: ['Shares batches & fees instantly', 'Books free demo classes'],
    chat: [
      ['me', 'Class 10 maths batch timings?'],
      ['ai', 'Weekday batch 6–7:30 PM, weekend 10 AM–12 PM. Fee ₹2,500/month. Free demo?'],
      ['me', 'Yes, Saturday'],
      ['ai', 'Demo booked for Saturday 10 AM 📚 We’ll remind you a day before.'],
    ],
  },
  {
    emoji: '🛍️',
    name: 'Retail & E-commerce',
    tint: 'from-emerald-50 to-white border-emerald-200',
    pains: ['“Is this in stock?” all day', 'COD and delivery questions'],
    gains: ['Live stock from Google Sheets', 'Captures orders as leads'],
    chat: [
      ['me', 'Blue kurti size M in stock?'],
      ['ai', 'Yes! 4 left in M, ₹899 with free delivery above ₹999. COD available.'],
      ['me', 'Book 1, Coimbatore'],
      ['ai', 'Order noted 🛍️ We’ll confirm on this number within an hour.'],
    ],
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
    'Sign up and sign in right away — your 7-day free trial starts instantly. After the trial, pick Starter (₹499) or Growth (₹999).',
  ],
];

function Bubble({ me, children }: { me?: boolean; children: React.ReactNode }) {
  return (
    <div className={me ? 'flex justify-end' : 'flex'}>
      <p
        className={
          me
            ? 'max-w-[85%] rounded-xl rounded-br-sm bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground'
            : 'max-w-[90%] rounded-xl rounded-bl-sm border bg-card px-3 py-2 text-[13px] shadow-sm'
        }
      >
        {children}
      </p>
    </div>
  );
}

function SectionTitle({ title, sub, pill }: { title: string; sub?: string; pill?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      {pill}
      <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {sub && <p className="mt-3 text-base text-muted-foreground sm:text-lg">{sub}</p>}
    </div>
  );
}

/** Hero illustration: a WhatsApp chat next to a mini flow canvas (HTML/CSS/SVG only). */
function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[520px]" aria-hidden>
      <div className="absolute -left-2 top-10 hidden w-[230px] rounded-2xl border border-[#E6EEE9] bg-white p-3 shadow-xl sm:block">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#5E6E64]">
          Flow · Welcome menu
        </div>
        <svg viewBox="0 0 206 210" className="w-full">
          <defs>
            <pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="#d3e0d8" />
            </pattern>
          </defs>
          <rect width="206" height="210" rx="10" fill="url(#dots)" />
          <path
            d="M103 44 V70 M103 108 C103 130 50 128 50 150 M103 108 C103 130 156 128 156 150"
            stroke="#9fb5a6"
            strokeWidth="1.5"
            fill="none"
          />
          <rect x="58" y="14" width="90" height="30" rx="8" fill="#ecfdf3" stroke="#86efac" />
          <text x="103" y="33" textAnchor="middle" fontSize="10" fontWeight="600" fill="#166534">
            Start
          </text>
          <rect x="38" y="70" width="130" height="38" rx="8" fill="#f5f3ff" stroke="#c4b5fd" />
          <text x="103" y="86" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#5b21b6">
            Buttons
          </text>
          <text x="103" y="99" textAnchor="middle" fontSize="8" fill="#5E6E64">
            Order · Menu · Talk
          </text>
          <rect x="8" y="150" width="84" height="34" rx="8" fill="#fffbeb" stroke="#fcd34d" />
          <text x="50" y="171" textAnchor="middle" fontSize="9" fontWeight="600" fill="#92400e">
            Question
          </text>
          <rect x="114" y="150" width="84" height="34" rx="8" fill="#ecfdf3" stroke="#86efac" />
          <text x="156" y="171" textAnchor="middle" fontSize="9" fontWeight="600" fill="#166534">
            AI agent
          </text>
        </svg>
      </div>
      <div className="ml-auto w-full max-w-[330px] overflow-hidden rounded-[30px] border-[7px] border-zinc-800 bg-white shadow-2xl">
        <div className="flex items-center gap-2 bg-[#008069] px-4 py-3 text-white">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">
            GL
          </span>
          <div>
            <div className="text-sm font-semibold">Green Leaf Bakery</div>
            <div className="text-[11px] opacity-80">online</div>
          </div>
        </div>
        <div className="space-y-2 bg-[#efeae2] p-3 text-[13px]">
          <div className="flex justify-end">
            <div className="rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-1.5 shadow-sm">
              Hi! Price of chocolate truffle?
            </div>
          </div>
          <div className="flex">
            <div className="max-w-[88%] rounded-lg rounded-tl-none bg-white px-3 py-1.5 shadow-sm">
              Chocolate truffle is ₹1,299 for 1 kg 🍫 It’s in stock. Would you like to order?
            </div>
          </div>
          <div className="grid gap-1">
            {['Order now', 'See the menu', 'Talk to us'].map((b) => (
              <div
                key={b}
                className="rounded-lg bg-white px-3 py-1.5 text-center font-medium text-[#027eb5] shadow-sm"
              >
                {b}
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <div className="rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-1.5 shadow-sm">Order now</div>
          </div>
          <div className="flex">
            <div className="max-w-[88%] rounded-lg rounded-tl-none bg-white px-3 py-1.5 shadow-sm">
              Lovely! Your name, please?
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-[#E6EEE9] bg-white p-6 shadow-[0_20px_50px_-25px_rgba(15,80,40,0.35)]">
      {children}
    </div>
  );
}

const features: {
  icon: LucideIcon;
  title: string;
  text: string;
  points: string[];
  visual: React.ReactNode;
}[] = [
  {
    icon: Sparkles,
    title: 'An AI agent that knows your business',
    text: 'It answers in your tone and your customers’ language, from what you teach it. Bring your own AI key and pay the provider directly.',
    points: [
      'English, Hindi, Hinglish, Tamil, Telugu and more',
      'Remembers returning customers',
      'Hands over to you any time',
    ],
    visual: (
      <MiniCard>
        <div className="grid gap-2 text-sm">
          <div className="ml-auto max-w-[80%] rounded-2xl rounded-tr-sm bg-[#ECFDF3] px-3.5 py-2">
            Kal subah open ho?
          </div>
          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-[#F7FAF8] px-3.5 py-2">
            Haan ji! Kal subah 9 baje se open hain 😊 Kuch reserve karun?
          </div>
        </div>
      </MiniCard>
    ),
  },
  {
    icon: Workflow,
    title: 'Flows with buttons, lists and questions',
    text: 'Build guided chats on a visual canvas. Menus, lead forms and booking requests run on WhatsApp and Telegram, and the AI steps in when needed.',
    points: [
      'Templates: welcome menu, FAQ bot, lead capture',
      'Test in a phone preview before going live',
      'Turn each flow on or off',
    ],
    visual: (
      <MiniCard>
        <div className="grid gap-2">
          {['Start', 'Buttons: Order · Menu · Talk', 'Question: your name?', 'Save lead'].map((t, i) => (
            <div key={t} className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ECFDF3] text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <span className="flex-1 rounded-xl border border-[#E6EEE9] px-3 py-2 text-sm">{t}</span>
            </div>
          ))}
        </div>
      </MiniCard>
    ),
  },
  {
    icon: BookOpen,
    title: 'Knowledge from documents and sheets',
    text: 'Upload PDFs and Word files, CSV or Excel, or link a Google Sheet. Use a sheet as information or as a product catalogue with live prices and stock.',
    points: [
      'Syncs Google Sheets every 30 minutes',
      'Quotes exact prices and stock',
      'Test what the AI would answer',
    ],
    visual: (
      <MiniCard>
        <div className="grid gap-2 text-sm">
          {[
            ['Menu and prices.pdf', 'Information'],
            ['Stock.xlsx', 'Products · 240 rows'],
            ['FAQ (Google Sheet)', 'Information · synced 5 min ago'],
          ].map(([n, d]) => (
            <div key={n} className="flex items-center justify-between rounded-xl bg-[#F7FAF8] px-3.5 py-2.5">
              <span className="font-medium">{n}</span>
              <span className="text-xs text-[#5E6E64]">{d}</span>
            </div>
          ))}
        </div>
      </MiniCard>
    ),
  },
  {
    icon: UserPlus,
    title: 'Leads and appointments, captured for you',
    text: 'Every enquiry becomes a lead with name, phone and interest. Bookings land in a calendar and in Google Calendar.',
    points: ['Tags and CSV export', 'Week calendar of bookings', 'Leads sent to your Google Sheet'],
    visual: (
      <MiniCard>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <div key={i} className="text-[#5E6E64]">
              {d}
            </div>
          ))}
          {Array.from({ length: 14 }).map((_, i) => (
            <div
              key={i}
              className={`h-10 rounded-lg ${[2, 4, 8, 11].includes(i) ? 'bg-primary/80' : 'bg-[#F7FAF8]'}`}
            />
          ))}
        </div>
      </MiniCard>
    ),
  },
  {
    icon: Phone,
    title: 'Boss Mode: run it from your phone',
    text: 'Message your own agent to check today’s numbers, add a product, update a FAQ or pause replies.',
    points: [
      '“stats”, “product: …”, “faq: …”',
      'Works on WhatsApp and Telegram',
      'Only your verified number',
    ],
    visual: (
      <MiniCard>
        <div className="grid gap-2 text-sm">
          <div className="ml-auto rounded-2xl rounded-tr-sm bg-[#ECFDF3] px-3.5 py-2 font-mono text-[13px]">
            stats
          </div>
          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-[#F7FAF8] px-3.5 py-2">
            Today: 42 chats · 9 leads · 3 bookings 📈
          </div>
        </div>
      </MiniCard>
    ),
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
    text: 'Your co-worker replies, captures leads and books appointments. You watch from the inbox and step in any time.',
  },
];

export default function Home() {
  return (
    <div className="min-h-dvh overflow-x-hidden">
      <LandingNav />

      {/* ───────── Hero ───────── */}
      <section className="relative overflow-hidden bg-[#F7FAF8]">
        <div
          className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-[#BBF7D0]/50 blur-3xl"
          aria-hidden
        />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-primary shadow-sm ring-1 ring-primary/15">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> 7-day free trial · Made
              in India
            </span>
            <h1 className="mt-6 font-display text-[44px] font-bold leading-[1.04] tracking-tight text-[#0F1F16] sm:text-6xl">
              An AI co-worker that answers every WhatsApp and Telegram message.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#5E6E64]">
              {BRAND.name} replies in seconds, guides customers with menus and buttons, quotes prices from
              your documents and sheets, books appointments and saves leads, in your customers’ language, day
              and night.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                className="h-12 rounded-full px-7 text-base shadow-lg shadow-primary/25"
                asChild
              >
                <Link href="/signup">
                  Start free trial <ArrowRight />
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 rounded-full bg-white px-7 text-base"
                asChild
              >
                <Link href="#how">See how it works</Link>
              </Button>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#5E6E64]">
              {['15-minute setup', 'No credit card', 'Bring your own AI key'].map((t) => (
                <span key={t} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-primary" /> {t}
                </span>
              ))}
            </div>
          </div>
          <HeroVisual />
        </div>
      </section>

      {/* ───────── Trust row ───────── */}
      <section className="border-y bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-12 gap-y-4 px-4 py-8 sm:px-6">
          {stats.map(([v, l]) => (
            <div key={l} className="flex items-baseline gap-2">
              <span className="font-display text-3xl font-bold text-[#0F1F16]">{v}</span>
              <span className="text-xs font-semibold uppercase tracking-widest text-[#5E6E64]">{l}</span>
            </div>
          ))}
          <span className="hidden h-8 w-px bg-border md:block" aria-hidden />
          <span className="flex items-center gap-2 text-sm text-[#5E6E64]">
            <ShieldCheck className="h-4 w-4 text-primary" /> Official WhatsApp Business API · Telegram Bot API
          </span>
        </div>
      </section>

      {/* ───────── Features (alternating rows) ───────── */}
      <section id="features" className="scroll-mt-20 bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            title="Everything your front desk does, on chat"
            sub="One co-worker for every conversation. No prompts to write."
          />
          <div className="mt-16 grid gap-20">
            {features.map((f, i) => (
              <div key={f.title} className="grid items-center gap-10 md:grid-cols-2">
                <div className={i % 2 ? 'md:order-2' : undefined}>
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ECFDF3] text-primary">
                    <f.icon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-5 font-display text-2xl font-semibold text-[#0F1F16] sm:text-3xl">
                    {f.title}
                  </h3>
                  <p className="mt-3 text-[16px] leading-relaxed text-[#5E6E64]">{f.text}</p>
                  <ul className="mt-5 grid gap-2">
                    {f.points.map((p) => (
                      <li key={p} className="flex gap-2 text-[15px] text-[#0F1F16]">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={i % 2 ? 'md:order-1' : undefined}>{f.visual}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── How it works ───────── */}
      <section id="how" className="scroll-mt-20 border-y bg-white py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            title="Live in three steps"
            sub="Most businesses are answering customers within 15 minutes."
          />
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-border/80 bg-[#F7FAF8] p-7">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary font-display text-lg font-semibold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-5 font-display text-xl font-semibold text-[#0F1F16]">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#5E6E64]">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────── Providers ───────── */}
      <section className="border-y bg-card py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            title="Bring your own AI. We support them all."
            sub="Use your own API key from any major provider. You control the model, the cost and the data."
          />
          <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {providers.map((p) => (
              <div
                key={p.name}
                className="flex flex-col items-center rounded-2xl border bg-background p-5 text-center"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-xl font-display text-lg font-bold text-white ${p.color}`}
                >
                  {p.name[0]}
                </span>
                <div className="mt-3 text-sm font-semibold">{p.name}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{p.models}</div>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-muted-foreground">
            No API key yet?{' '}
            <span className="font-medium text-primary">Groq and Google Gemini offer free tiers</span> —
            perfect to start.
          </p>
        </div>
      </section>

      {/* ───────── Use cases ───────── */}
      <section id="use-cases" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionTitle
            title="See it working for YOUR business"
            sub="Real problems, real conversations. Find your industry."
          />
          <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {industries.map((ind) => (
              <div
                key={ind.name}
                className={`overflow-hidden rounded-2xl border bg-gradient-to-b ${ind.tint}`}
              >
                <div className="p-6">
                  <h3 className="flex items-center gap-2.5 font-display text-lg font-semibold">
                    <span className="text-2xl">{ind.emoji}</span> {ind.name}
                  </h3>
                  <ul className="mt-4 space-y-1.5 text-sm">
                    {ind.pains.map((p) => (
                      <li
                        key={p}
                        className="flex items-center gap-2 text-muted-foreground line-through decoration-red-400/70"
                      >
                        <X className="h-3.5 w-3.5 shrink-0 text-red-500" /> {p}
                      </li>
                    ))}
                    {ind.gains.map((g) => (
                      <li key={g} className="flex items-center gap-2 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> {g}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2 border-t bg-background/70 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Live demo
                  </p>
                  {ind.chat.map(([who, text], i) => (
                    <Bubble key={i} me={who === 'me'}>
                      {text}
                    </Bubble>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Made in India ───────── */}
      <section className="border-y border-green-200/70 bg-green-50/60 py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <SectionTitle
            pill={
              <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-green-300 bg-card px-4 py-1 text-sm font-semibold text-green-800">
                <Flag className="h-3.5 w-3.5" /> Built in India · for Indian businesses
              </span>
            }
            title="Indian SaaS, Indian pricing"
          />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: IndianRupee,
                title: 'No AI markup. Ever.',
                text: 'Bring your own OpenAI, Claude or Gemini key and pay the provider directly. We don’t take a cut.',
              },
              {
                icon: Languages,
                title: 'Speaks your customers’ language',
                text: 'Tamil, Hindi, Telugu, Kannada, English — even Tanglish and Hinglish. It replies the way they type.',
              },
              {
                icon: ShieldCheck,
                title: 'Your data stays yours',
                text: 'Keys encrypted with AES-256. Google connected through your own OAuth app. Disconnect anytime.',
              },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-green-200 bg-card p-6 text-center">
                <Icon className="mx-auto h-7 w-7 text-primary" />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Pricing ───────── */}
      <section id="pricing" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            pill={
              <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-1 text-sm font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" /> Early access pricing
              </span>
            }
            title="Create your 24/7 AI co-worker"
            sub="Costs less than what you spend on chai every month."
          />
          <PricingCards />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Sign up and start right away. No card needed for the free trial.
          </p>
        </div>
      </section>

      {/* ───────── FAQ ───────── */}
      <section id="faq" className="scroll-mt-20 border-y bg-card py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <SectionTitle
            title="The questions every business owner asks us"
            sub="Straight answers. No fluff."
          />
          <div className="mt-10 space-y-3">
            {faqs.map(([q, a]) => (
              <details key={q} className="group rounded-2xl border bg-background px-5 py-4 open:shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-muted-foreground transition-transform group-open:rotate-45">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-8 text-center text-sm text-muted-foreground">
            Still have questions? Email{' '}
            <a
              href={`mailto:${BRAND.email}`}
              className="font-medium text-primary underline underline-offset-2"
            >
              {BRAND.email}
            </a>{' '}
            or WhatsApp {BRAND.phoneDisplay}.
          </p>
        </div>
      </section>

      {/* ───────── Contact ───────── */}
      <section id="contact" className="scroll-mt-20 py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Let’s talk</h2>
            <p className="mt-3 text-muted-foreground">
              Want a demo, setup help or a custom plan? Send a message — it lands straight in our WhatsApp.
            </p>
            <div className="mt-8 space-y-3">
              {[
                {
                  icon: MessageCircle,
                  label: 'WhatsApp',
                  value: BRAND.phoneDisplay,
                  href: whatsappLink(`Hi ${BRAND.name} team!`),
                },
                { icon: Phone, label: 'Call us', value: BRAND.phoneDisplay, href: `tel:+91${BRAND.phone}` },
                { icon: Mail, label: 'Email', value: BRAND.email, href: `mailto:${BRAND.email}` },
              ].map(({ icon: Icon, label, value, href }) => (
                <a
                  key={label}
                  href={href}
                  target={href.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className="font-medium">{value}</div>
                  </div>
                </a>
              ))}
            </div>
          </div>
          <ContactForm />
        </div>
      </section>

      {/* ───────── CTA band ───────── */}
      <section className="bg-primary px-4 py-20 text-center text-primary-foreground">
        <h2 className="mx-auto max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          Your competitors already reply in seconds.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg opacity-80">
          While you read this, their customers are getting answers. Yours can too — tonight.
        </p>
        <Button
          size="lg"
          className="mt-9 h-13 rounded-xl bg-white px-8 text-base text-primary hover:bg-white/90"
          asChild
        >
          <Link href="/signup">
            Get your AI co-worker <ArrowRight />
          </Link>
        </Button>
        <p className="mt-4 text-sm opacity-70">7-day free trial · No credit card · Start in 2 minutes</p>
      </section>

      {/* ───────── Footer ───────── */}
      <footer className="bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
          <div>
            <Logo className="[&_img]:h-9" />
            <p className="mt-3 max-w-xs text-sm text-muted-foreground">{BRAND.tagline}.</p>
          </div>
          <div className="grid grid-cols-2 gap-x-12 gap-y-2 text-sm">
            <a href="#features" className="text-muted-foreground hover:text-foreground">
              Features
            </a>
            <a
              href={`mailto:${BRAND.email}`}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
            >
              <Mail className="h-4 w-4" /> {BRAND.email}
            </a>
            <a href="#pricing" className="text-muted-foreground hover:text-foreground">
              Pricing
            </a>
            <a
              href={`tel:+91${BRAND.phone}`}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
            >
              <Phone className="h-4 w-4" /> {BRAND.phoneDisplay}
            </a>
            <a href="#faq" className="text-muted-foreground hover:text-foreground">
              FAQ
            </a>
            <a
              href={whatsappLink(`Hi ${BRAND.name} team!`)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp us
            </a>
            <Link href="/login" className="text-muted-foreground hover:text-foreground">
              Sign in
            </Link>
          </div>
        </div>
        <div className="border-t">
          <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-muted-foreground sm:px-6">
            © {new Date().getFullYear()} {BRAND.name} — AI co-workers for WhatsApp &amp; Telegram ·{' '}
            {BRAND.url.replace('https://', '')}
          </p>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 border-t px-4 py-4 text-xs text-muted-foreground sm:px-6">
          <Link href="/terms" className="hover:text-foreground">
            Terms of Service
          </Link>
          <Link href="/refund-policy" className="hover:text-foreground">
            Refund &amp; Cancellation
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </div>
  );
}
