import Link from 'next/link';
import {
  BookOpen,
  Bot,
  FileText,
  KeyRound,
  MessageCircle,
  Package,
  Phone,
  Plug,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/misc';

const sections = [
  {
    icon: Bot,
    title: '1. Set up your agent',
    body: [
      'Go to Agent Config → Personality. Give your agent a name, choose a tone and language, and add any rules it must always follow.',
      'Use “Preview prompt” to see exactly what the AI is told.',
    ],
    link: { href: '/agent?tab=personality', label: 'Open Personality' },
  },
  {
    icon: BookOpen,
    title: '2. Teach it your business',
    body: [
      'Fill in Knowledge Base → Business details, Products & services and Common questions. Write it the way you would brief a new employee.',
      'Changes save automatically and apply to the very next message.',
    ],
    link: { href: '/knowledge', label: 'Open Knowledge Base' },
  },
  {
    icon: KeyRound,
    title: '3. Add your AI key',
    body: [
      'Agent Config → API Keys. Pick a provider (OpenAI, Anthropic, Google, Groq, OpenRouter, DeepSeek or Mistral), choose a model and paste your key.',
      'You pay the provider directly. Keys are encrypted and never shown again. Use “Test” to check it works.',
      'Set a monthly spending limit on the key in your AI provider’s dashboard (billing or usage limits), so costs can never run away.',
      'Cheaper models (marked $) are fine for most support conversations.',
    ],
    link: { href: '/agent?tab=keys', label: 'Open API Keys' },
  },
  {
    icon: MessageCircle,
    title: '4. Connect a channel',
    body: [
      'Telegram: create a bot with @BotFather and paste the token.',
      'WhatsApp Business API (recommended): add your Phone number ID, access token and app secret from Meta, then paste the Callback URL and Verify token into Meta’s webhook settings and subscribe to “messages”.',
      'WhatsApp QR: scan with your phone. This is unofficial and your number can be banned — use a spare number.',
    ],
    link: { href: '/integrations?tab=channels', label: 'Open Channels' },
  },
  {
    icon: Sparkles,
    title: '5. Pick skills',
    body: [
      'Skills are ready-made behaviours, like FAQ Bot, Appointment Scheduler, Lead Capture, Complaint Handler, Order Tracker and Returns & Refunds.',
      'Need something custom? Describe it in Skill Store → AI Skill Creator.',
    ],
    link: { href: '/agent?tab=skills', label: 'Open Skills' },
  },
  {
    icon: Plug,
    title: '6. Connect Google with your own Cloud credentials (optional)',
    body: [
      'In Google Cloud Console create a project, enable the Sheets / Calendar / Gmail / Drive / Docs APIs, set up the OAuth consent screen (publish it so access doesn’t expire after 7 days) and create an OAuth client of type Web application.',
      'Add the redirect URI shown on the Integrations page, then paste the Client ID and Client secret there and click Connect Google account.',
      'Agent Config → Google Sheets: add a sheet the agent reads (price list, stock, menu) and a sheet where it logs leads. Appointments go to Google Calendar automatically.',
    ],
    link: { href: '/integrations', label: 'Open Integrations' },
  },
  {
    icon: Workflow,
    title: 'Create your first flow',
    body: [
      'Flows → New flow → pick a template (Welcome menu, Lead capture, Appointment request, FAQ menu) or start blank.',
      'Add steps from the left, drag from a button’s dot to the next step, and click a step to edit it. Press Test to try it in a chat preview.',
      'Choose when it starts (keyword, first message, any message or manual), press Publish, then turn it on in the Flows list. Customers can type “menu” to restart, “stop” to leave or “human” to reach your team.',
      'Flow messages don’t use your AI key or count toward AI replies.',
    ],
    link: { href: '/flows', label: 'Open Flows' },
  },
  {
    icon: FileText,
    title: 'Upload knowledge documents',
    body: [
      'Knowledge → Documents: drop in PDF, Word (.docx), TXT or Markdown files up to 10 MB. Scanned PDFs without selectable text can’t be read.',
      'The agent searches them when customers ask questions. Use the Test tab to see which part of a document it would use. Turn a document off to stop using it.',
    ],
    link: { href: '/knowledge', label: 'Open Knowledge' },
  },
  {
    icon: Package,
    title: 'Connect your products sheet',
    body: [
      'Knowledge → Products → Add catalogue. Paste a Google Sheets link shared as “Anyone with the link”, or use a private sheet through your Google connection.',
      'Check the preview, match the columns (name is required; price, stock, SKU and category help), then save. It syncs every 30 minutes, or press Sync now.',
      'The agent quotes names and prices exactly as in the sheet and says “out of stock” when stock is 0.',
    ],
    link: { href: '/knowledge', label: 'Open Products' },
  },
  {
    icon: Phone,
    title: 'Boss Mode',
    body: [
      'Add your own number in Agent Config → Personality → Boss Mode. Then message your agent from that number:',
      '“stats”: today’s numbers · “info: Closed Monday for Diwali” · “product: Mango shake ₹120” · “faq: Do you deliver? | Yes, within 5 km” · “pause” / “resume” · “help”.',
      'On Telegram, tap “Share contact” in the bot once so it knows your number.',
    ],
  },
];

export default function DocsPage() {
  return (
    <div className="max-w-4xl">
      <PageHeader title="Documentation" description="Everything you need to get your AI partner live." />
      <div className="space-y-4">
        {sections.map(({ icon: Icon, title, body, link }) => (
          <Card key={title}>
            <CardHeader className="flex-row items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Icon className="h-4.5 w-4.5" />
              </span>
              <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              {body.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {link && (
                <Link href={link.href} className="inline-block pt-1 font-medium text-primary hover:underline">
                  {link.label} →
                </Link>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
