'use client';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Sheet, Sparkles, Store, UserRound, type LucideIcon } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/ui/misc';
import { SkillsTab } from '@/components/agent/skills-tab';
import { SkillStoreTab } from '@/components/agent/skill-store-tab';
import { ApiKeysTab } from '@/components/agent/api-keys-tab';
import { PersonalityTab } from '@/components/agent/personality-tab';
import { SheetsTab } from '@/components/agent/sheets-tab';
import { DocsSection } from '@/components/agent/docs-section';
import { LivePreview } from '@/components/agent/live-preview';

const TABS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'personality', label: 'Personality & Boss Mode', icon: UserRound },
  { id: 'skills', label: 'Skills', icon: Sparkles },
  { id: 'store', label: 'Skill Store', icon: Store },
  { id: 'keys', label: 'API keys', icon: KeyRound },
  { id: 'sheets', label: 'Sheets & Docs', icon: Sheet },
];

function AgentConfig() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab')! : 'personality';
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Tabs
        value={tab}
        onValueChange={(v) => router.replace(`/agent?tab=${v}`, { scroll: false })}
        className="min-w-0"
      >
        <TabsList variant="underline" className="mb-6 overflow-x-auto scrollbar-thin">
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="whitespace-nowrap">
              <Icon /> {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="personality">
          <PersonalityTab />
        </TabsContent>
        <TabsContent value="skills">
          <SkillsTab />
        </TabsContent>
        <TabsContent value="store">
          <SkillStoreTab />
        </TabsContent>
        <TabsContent value="keys">
          <ApiKeysTab />
        </TabsContent>
        <TabsContent value="sheets">
          <SheetsTab />
          <DocsSection />
        </TabsContent>
      </Tabs>
      <LivePreview />
    </div>
  );
}

export default function AgentPage() {
  return (
    <div>
      <PageHeader
        title="Agent"
        description="How your AI co-worker talks, what it can do, and which AI model it uses."
      />
      <Suspense>
        <AgentConfig />
      </Suspense>
    </div>
  );
}
