import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  UserPlus,
  Workflow,
  CheckCircle2,
  Clock,
  IndianRupee,
  Languages,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Sparkles,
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

const stats = [
  ['24/7', 'Replies, day and night'],
  ['15 min', 'Typical setup time'],
  ['40+', 'Ready-made skills'],
  ['7', 'AI providers supported'],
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
              Every customer message answered in seconds.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#5E6E64]">
              {BRAND.name} is an AI co-worker for WhatsApp and Telegram. It answers questions from your
              documents and price lists, guides customers with menus and buttons, books appointments and
              captures leads, in your customers’ language, around the clock.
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

      {/* ───────── Works with ───────── */}
      <section className="border-y bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-4 py-9 sm:px-6 md:flex-row md:justify-between">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5E6E64]">
            Works with the tools you already use
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
            {[
              { name: 'WhatsApp', logo: <WhatsAppLogo className="h-7 w-7" /> },
              { name: 'Telegram', logo: <TelegramLogo className="h-7 w-7" /> },
              { name: 'Sheets', logo: <GoogleLogo name="googlesheets" className="h-7 w-7" /> },
              { name: 'Calendar', logo: <GoogleLogo name="googlecalendar" className="h-7 w-7" /> },
              { name: 'Gmail', logo: <GoogleLogo name="gmail" className="h-7 w-7" /> },
              { name: 'Drive', logo: <GoogleLogo name="googledrive" className="h-7 w-7" /> },
            ].map((t) => (
              <li key={t.name} className="flex items-center gap-2 text-sm font-semibold text-[#0F1F16]">
                {t.logo} {t.name}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────── Numbers ───────── */}
      <section className="bg-[#F7FAF8]">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 pt-16 sm:px-6 md:grid-cols-4">
          {stats.map(([v, l]) => (
            <div key={l} className="rounded-2xl border border-[#E6EEE9] bg-white px-6 py-5 text-center">
              <div className="font-display text-3xl font-bold text-primary">{v}</div>
              <div className="mt-1 text-sm text-[#5E6E64]">{l}</div>
            </div>
          ))}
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
      <section className="bg-white py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Bring your own AI
            </span>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0F1F16] sm:text-4xl">
              Your model, your key, your costs.
            </h2>
            <p className="mt-4 text-[16px] leading-relaxed text-[#5E6E64]">
              Connect an API key from the provider you trust. You pay them directly at their price, with no
              markup from us, and you can switch models any time. Add a fallback model so replies keep flowing
              if one provider is busy.
            </p>
            <p className="mt-4 text-sm text-[#5E6E64]">
              New to AI keys?{' '}
              <span className="font-semibold text-primary">Groq and Google Gemini have free tiers</span> that
              are perfect to start.
            </p>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {providers.map((p) => (
              <li
                key={p.name}
                className="flex items-center gap-3 rounded-2xl border border-[#E6EEE9] bg-[#F7FAF8] p-4"
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-base font-bold text-white ${p.color}`}
                >
                  {p.name[0]}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-[#0F1F16]">{p.name}</span>
                  <span className="block truncate text-xs text-[#5E6E64]">{p.models}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────── Use cases ───────── */}
      <section id="use-cases" className="scroll-mt-20 border-y bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            title="Built for businesses that live on chat"
            sub="See how CoWork handles real conversations in your industry."
          />
          <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {industries.map((ind) => (
              <article
                key={ind.name}
                className="flex flex-col overflow-hidden rounded-3xl border border-[#E6EEE9] bg-white"
              >
                <div className="p-6">
                  <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-[#0F1F16]">
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ECFDF3] text-xl"
                      aria-hidden
                    >
                      {ind.emoji}
                    </span>
                    {ind.name}
                  </h3>
                  <ul className="mt-4 grid gap-1.5 text-sm">
                    {ind.gains.map((g) => (
                      <li key={g} className="flex items-center gap-2 text-[#0F1F16]">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> {g}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-auto space-y-2 bg-[#efeae2] p-4">
                  {ind.chat.slice(0, 3).map(([who, text], i) => (
                    <Bubble key={i} me={who === 'me'}>
                      {text}
                    </Bubble>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Why CoWork ───────── */}
      <section className="bg-white py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            title="Why businesses choose CoWork"
            sub="Built in India for businesses that sell on WhatsApp and Telegram."
          />
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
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
                text: 'Keys encrypted at rest, Google connected through your own OAuth app, and every tenant isolated.',
              },
              {
                icon: Clock,
                title: 'Live in minutes',
                text: 'Templates for welcome menus, FAQs and lead capture. Most businesses go live the same day.',
              },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-[#E6EEE9] bg-[#F7FAF8] p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-primary shadow-sm">
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold text-[#0F1F16]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5E6E64]">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Pricing ───────── */}
      <section id="pricing" className="scroll-mt-20 border-y bg-[#F7FAF8] py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionTitle
            title="Simple plans that grow with you"
            sub="Start with a 7-day free trial. No card needed. Upgrade when you’re ready."
          />
          <PricingCards />
          <p className="mt-6 text-center text-sm text-[#5E6E64]">
            All plans include flows, knowledge sources, leads and appointments. Prices in INR.
          </p>
        </div>
      </section>

      {/* ───────── FAQ ───────── */}
      <section id="faq" className="scroll-mt-20 bg-white py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#0F1F16] sm:text-4xl">
              Frequently asked questions
            </h2>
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
          <div className="divide-y rounded-2xl border border-[#E6EEE9]">
            {faqs.map(([q, a]) => (
              <details key={q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-[#0F1F16]">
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
      <section id="contact" className="scroll-mt-20 border-t bg-[#F7FAF8] py-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Talk to us</span>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#0F1F16] sm:text-4xl">
              Book a demo or get setup help
            </h2>
            <p className="mt-4 text-[#5E6E64]">
              Tell us about your business and we’ll show you CoWork working on your own WhatsApp number.
              Messages reach our team directly.
            </p>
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
                  className="flex items-center gap-4 rounded-2xl border border-[#E6EEE9] bg-white p-4 transition-colors hover:border-primary/40"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ECFDF3] text-primary">
                    <Icon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <span>
                    <span className="block text-xs text-[#5E6E64]">{label}</span>
                    <span className="block font-medium text-[#0F1F16]">{value}</span>
                  </span>
                </a>
              ))}
            </div>
          </div>
          <ContactForm />
        </div>
      </section>

      {/* ───────── CTA band ───────── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#15803D] to-[#0f5f2e] px-4 py-24 text-center text-white">
        <div
          className="pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-white/10 blur-2xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-[#BBF7D0]/20 blur-3xl"
          aria-hidden
        />
        <h2 className="relative mx-auto max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          Give every customer an instant, accurate answer.
        </h2>
        <p className="relative mx-auto mt-4 max-w-xl text-lg text-white/85">
          Set up your AI co-worker today and never miss an enquiry again.
        </p>
        <div className="relative mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            size="lg"
            className="h-12 rounded-full bg-white px-8 text-base text-primary hover:bg-white/90"
            asChild
          >
            <Link href="/signup">
              Start free trial <ArrowRight />
            </Link>
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 rounded-full border-white/40 bg-transparent px-8 text-base text-white hover:bg-white/10"
            asChild
          >
            <Link href="#contact">Book a demo</Link>
          </Button>
        </div>
        <p className="relative mt-5 text-sm text-white/70">
          7-day free trial · No credit card · Cancel any time
        </p>
      </section>

      {/* ───────── Footer ───────── */}
      <footer className="bg-[#0F1F16] text-white/80">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo className="[&_img]:h-9 [&_img]:brightness-0 [&_img]:invert" />
            <p className="mt-4 max-w-xs text-sm text-white/60">{BRAND.tagline}.</p>
          </div>
          <nav aria-label="Product" className="grid content-start gap-2 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/50">Product</span>
            <a href="#features" className="hover:text-white">
              Features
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
          <nav aria-label="Company" className="grid content-start gap-2 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/50">Company</span>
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
          <nav aria-label="Contact" className="grid content-start gap-2 text-sm">
            <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/50">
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
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between sm:px-6">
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
