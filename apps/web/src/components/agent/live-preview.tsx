'use client';
import { useQuery } from '@tanstack/react-query';
import { Bot, Sparkles } from 'lucide-react';
import { get } from '@/lib/api';

type Agent = {
  name: string;
  businessName: string;
  tone: string;
  language: string;
  isActive: boolean;
  provider: string | null;
  model: string | null;
};

const SAMPLES: Record<string, string> = {
  friendly: 'Hi there! 😊 Yes, we’re open today till 9 pm. Would you like me to keep a cake aside for you?',
  professional: 'Good afternoon. We are open today until 9 pm. May I help you place an order?',
  casual: 'Hey! Yep, open till 9 tonight. Want me to save you something?',
  enthusiastic: 'Yes!! We’re open till 9 pm today 🎉 Shall I reserve your favourite for you?',
  empathetic:
    'Thanks for checking with us. We’re open until 9 pm today, so no rush at all. How can I make this easy for you?',
  concise: 'Open today till 9 pm. Want to order?',
};
const HINDI: Record<string, string> = {
  Hindi: 'नमस्ते! हाँ, आज हम रात 9 बजे तक खुले हैं। क्या मैं आपके लिए ऑर्डर रख दूँ?',
  Hinglish: 'Hi! Haan, aaj hum 9 baje tak open hain. Kya main aapke liye order rakh doon?',
};

/** Sticky phone showing how the agent would answer, in its saved tone and language. */
export function LivePreview() {
  const { data } = useQuery({ queryKey: ['agent'], queryFn: () => get<{ agent: Agent }>('/agent') });
  const a = data?.agent;
  const reply = (a && HINDI[a.language]) ?? SAMPLES[a?.tone ?? 'friendly'] ?? SAMPLES.friendly;
  return (
    <div className="sticky top-20 hidden xl:block">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Sparkles className="h-4 w-4 text-primary" /> Live preview
      </div>
      <div className="mx-auto w-[300px] overflow-hidden rounded-[34px] border-[7px] border-zinc-800 bg-white shadow-xl">
        <div className="flex items-center gap-2 bg-[#008069] px-4 py-3 text-white">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
            <Bot className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{a?.businessName || 'Your business'}</div>
            <div className="text-[11px] opacity-80">{a?.isActive === false ? 'paused' : 'online'}</div>
          </div>
        </div>
        <div className="space-y-2 bg-[#efeae2] p-3" style={{ minHeight: 360 }}>
          <div className="flex justify-end">
            <div className="max-w-[80%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-1.5 text-[13px] shadow-sm">
              Hi, are you open today?
            </div>
          </div>
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-lg rounded-tl-none bg-white px-3 py-1.5 text-[13px] shadow-sm">
              <div className="mb-0.5 text-[11px] font-semibold text-primary">{a?.name || 'Assistant'}</div>
              {reply}
            </div>
          </div>
        </div>
      </div>
      <dl className="mx-auto mt-4 grid w-[300px] grid-cols-2 gap-2 text-xs">
        {[
          ['Tone', a?.tone ?? '—'],
          ['Language', a?.language ?? '—'],
          ['Model', a?.model ?? 'Add a key'],
          ['Status', a?.isActive === false ? 'Paused' : 'Active'],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white px-3 py-2 ring-1 ring-border">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="truncate font-medium capitalize">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mx-auto mt-3 w-[300px] text-center text-[11px] text-muted-foreground">
        Sample reply. Updates after you save.
      </p>
    </div>
  );
}
