'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Inbox, MessagesSquare, Plus, Settings, Trash2, Users } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Badge, StatusPill } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, SectionCard } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, EmptyState, PageHeader, Skeleton } from '@/components/ui/misc';
import { Checkbox, Combobox, RadioGroup, RadioGroupItem } from '@/components/ui/form-controls';
import { DataTable, FileDropzone, KeyValue, Sheet, StatCard, UsageMeter } from '@/components/ui/data';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CodeField } from '@/components/copy-field';
import { ChannelIcon } from '@/components/channel-badge';

const ROWS = [
  { id: '1', name: 'Asha Rao', channel: 'Telegram', messages: 42 },
  { id: '2', name: 'Vikram S', channel: 'WhatsApp', messages: 17 },
  { id: '3', name: 'Meera K', channel: 'WhatsApp', messages: 88 },
];

export function UiShowcase() {
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [combo, setCombo] = useState<string | null>(null);
  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">
      <PageHeader
        title="UI components"
        description="Development-only gallery of the design system."
        breadcrumbs={[{ label: 'Dev', href: '/dev/ui' }, { label: 'UI' }]}
        actions={<Button>Primary action</Button>}
      />

      <SectionCard title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="link">Link</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button loading>Saving</Button>
          <IconButton label="Settings">
            <Settings />
          </IconButton>
          <IconButton label="Delete" variant="outline" size="sm">
            <Trash2 />
          </IconButton>
        </div>
      </SectionCard>

      <SectionCard title="Inputs">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="d-in">Name</Label>
            <Input id="d-in" placeholder="Your business" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="d-cb">Combobox</Label>
            <Combobox
              id="d-cb"
              value={combo}
              onChange={setCombo}
              options={[
                { value: 'en', label: 'English' },
                { value: 'hi', label: 'Hindi' },
                { value: 'ta', label: 'Tamil' },
              ]}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="d-ta">Message</Label>
            <Textarea id="d-ta" rows={3} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox defaultChecked /> Send a summary every day
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch defaultChecked /> AI replies on
          </label>
          <RadioGroup defaultValue="a" className="flex gap-4">
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="a" /> Option A
            </label>
            <label className="flex items-center gap-2 text-sm">
              <RadioGroupItem value="b" /> Option B
            </label>
          </RadioGroup>
        </div>
      </SectionCard>

      <SectionCard title="Badges and channels">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Default</Badge>
          <Badge variant="warning">Warning</Badge>
          <Badge variant="danger">Danger</Badge>
          <Badge variant="info">Info</Badge>
          <Badge variant="violet">Violet</Badge>
          <Badge variant="outline">Outline</Badge>
          <StatusPill>Connected</StatusPill>
          <StatusPill variant="danger">Disconnected</StatusPill>
          <ChannelIcon type="TELEGRAM" className="h-5 w-5 text-sky" />
          <ChannelIcon type="WHATSAPP_CLOUD" className="h-5 w-5 text-primary" />
          <Avatar name="Asha Rao" />
        </div>
      </SectionCard>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Conversations" value="1,240" delta={12.4} icon={MessagesSquare} />
        <StatCard label="Leads" value="86" delta={-3.1} icon={Users} />
        <Card>
          <CardHeader>
            <CardTitle>Usage</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <UsageMeter label="AI replies" used={1240} limit={3000} />
            <UsageMeter label="Channels" used={3} limit={3} />
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="one">
        <TabsList variant="underline">
          <TabsTrigger value="one">Underline</TabsTrigger>
          <TabsTrigger value="two">Tabs</TabsTrigger>
        </TabsList>
        <TabsContent value="one">
          <Tabs defaultValue="a">
            <TabsList>
              <TabsTrigger value="a">Pill</TabsTrigger>
              <TabsTrigger value="b">Tabs</TabsTrigger>
            </TabsList>
          </Tabs>
        </TabsContent>
        <TabsContent value="two">Second tab</TabsContent>
      </Tabs>

      <DataTable
        rows={ROWS}
        rowKey={(r) => r.id}
        columns={[
          { key: 'name', header: 'Name', cell: (r) => r.name, sortValue: (r) => r.name },
          { key: 'channel', header: 'Channel', cell: (r) => r.channel },
          {
            key: 'messages',
            header: 'Messages',
            cell: (r) => r.messages,
            sortValue: (r) => r.messages,
            className: 'text-right tabular',
          },
        ]}
      />

      <SectionCard title="Other">
        <div className="grid gap-4 sm:grid-cols-2">
          <KeyValue
            items={[
              { label: 'Plan', value: 'Starter' },
              { label: 'Renews', value: '1 Dec 2026' },
            ]}
          />
          <CodeField label="Webhook URL" value="https://example.com/webhooks/telegram/abc" />
          <FileDropzone
            hint="PDF, DOCX or TXT up to 10 MB"
            maxBytes={10 * 1024 * 1024}
            onFiles={(f) => toast(`${f.length} file(s)`)}
          />
          <div className="space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setSheet(true)}>
              Open sheet
            </Button>
            <Button variant="outline" onClick={() => setDialog(true)}>
              Open dialog
            </Button>
            <Button variant="outline" onClick={() => toast.success('Saved')}>
              Toast
            </Button>
          </div>
        </div>
      </SectionCard>

      <EmptyState
        icon={Inbox}
        title="No conversations yet"
        description="Connect a channel to start."
        action={
          <Button>
            <Plus /> Connect
          </Button>
        }
      />

      <Sheet open={sheet} onOpenChange={setSheet} title="Side sheet" description="For details and editing.">
        Sheet content
      </Sheet>
      <Dialog open={dialog} onOpenChange={setDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dialog</DialogTitle>
            <DialogDescription>Dialogs trap focus and close on Escape.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </main>
  );
}
