import { CalendarCheck, MessageCircle, Workflow } from 'lucide-react';
import { BRAND } from '@cowork/shared/brand';
import { Logo } from '@/components/brand';

const points = [
  {
    icon: MessageCircle,
    title: 'Answers every message',
    text: 'WhatsApp and Telegram, day and night, in your tone.',
  },
  { icon: Workflow, title: 'Guided flows', text: 'Menus, buttons and questions that capture leads for you.' },
  {
    icon: CalendarCheck,
    title: 'Books and follows up',
    text: 'Appointments, product prices and FAQs from your own data.',
  },
];

function ChatMock() {
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_-20px_rgba(15,80,40,0.35)] ring-1 ring-black/5">
      <div className="flex items-center gap-2 bg-[#008069] px-4 py-3 text-white">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">
          GL
        </span>
        <div>
          <div className="text-sm font-semibold">Green Leaf Bakery</div>
          <div className="text-[11px] opacity-80">online</div>
        </div>
      </div>
      <div className="space-y-2 bg-[#efeae2] p-4 text-[13px]">
        <div className="flex justify-end">
          <div className="rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-1.5 shadow-sm">
            Do you have eggless cakes?
          </div>
        </div>
        <div className="flex">
          <div className="max-w-[85%] rounded-lg rounded-tl-none bg-white px-3 py-1.5 shadow-sm">
            Yes! 🎂 Every cake can be made eggless. The black forest is ₹650 for 500 g. Shall I book one for
            you?
          </div>
        </div>
        <div className="grid gap-1">
          {['Book a cake', 'See the menu'].map((b) => (
            <div
              key={b}
              className="rounded-lg bg-white px-3 py-1.5 text-center font-medium text-[#027eb5] shadow-sm"
            >
              {b}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[1fr_1.05fr]">
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <Logo className="[&_img]:h-9" />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-xs text-muted-foreground">
          © {new Date().getFullYear()} {BRAND.name}
        </p>
      </main>
      <aside className="relative hidden overflow-hidden bg-[#ECFDF3] lg:flex lg:flex-col lg:items-center lg:justify-center lg:gap-10 lg:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#BBF7D0]/60 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-10 h-80 w-80 rounded-full bg-[#BBF7D0]/50 blur-3xl" />
        <div className="relative z-10 max-w-md">
          <h2 className="font-display text-[34px] font-semibold leading-tight text-[#0F1F16]">
            Your AI co-worker for WhatsApp and Telegram.
          </h2>
          <ul className="mt-8 space-y-5">
            {points.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </span>
                <span>
                  <span className="block font-semibold text-[#0F1F16]">{title}</span>
                  <span className="block text-sm text-[#5E6E64]">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative z-10 flex w-full max-w-md justify-center">
          <ChatMock />
        </div>
      </aside>
    </div>
  );
}
