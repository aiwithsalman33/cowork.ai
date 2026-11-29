'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { UsageMeter } from '@/components/ui/data';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BusinessInfo } from '@/components/knowledge/business-info';
import { SourcesTab, type SourcesRes } from '@/components/knowledge/sources-tab';
import { CatalogueTab } from '@/components/knowledge/catalogue-tab';
import { TestTab } from '@/components/knowledge/test-tab';
import { AddKnowledgeDialog } from '@/components/knowledge/add-knowledge';
import { get } from '@/lib/api';

export default function KnowledgePage() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState('sources');
  const { data, isLoading } = useQuery({
    queryKey: ['knowledge-sources'],
    queryFn: () => get<SourcesRes>('/knowledge/sources'),
    refetchInterval: (q) =>
      q.state.data?.documents.some((d) => d.status === 'PROCESSING') ||
      q.state.data?.productSources.some((s) => s.status === 'SYNCING' || s.status === 'PENDING')
        ? 3000
        : false,
  });
  const u = data?.usage;
  const sourceCount = (data?.documents.length ?? 0) + (data?.productSources.length ?? 0);

  return (
    <div>
      <PageHeader
        title="Knowledge"
        description="Everything your agent knows: your business details, documents, spreadsheets and product catalogues."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add knowledge
          </Button>
        }
      />

      <div className="mb-8 grid gap-4 rounded-2xl border bg-surface p-5 sm:grid-cols-3">
        {u ? (
          <>
            <UsageMeter label="Sources" used={u.docs.used} limit={u.docs.limit} />
            <UsageMeter label="Characters" used={u.chars.used} limit={u.chars.limit} />
            <UsageMeter label="Product rows" used={u.rows.used} limit={u.rows.limit} />
          </>
        ) : (
          <div className="h-10 sm:col-span-3" />
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="underline" className="mb-6">
          <TabsTrigger value="sources">Sources{sourceCount ? ` (${sourceCount})` : ''}</TabsTrigger>
          <TabsTrigger value="products">
            Products{u?.rows.used ? ` (${u.rows.used.toLocaleString('en-IN')})` : ''}
          </TabsTrigger>
          <TabsTrigger value="info">Business info</TabsTrigger>
          <TabsTrigger value="test">Test</TabsTrigger>
        </TabsList>
        <TabsContent value="sources">
          <SourcesTab data={data} loading={isLoading} onAdd={() => setAdding(true)} />
        </TabsContent>
        <TabsContent value="products">
          <CatalogueTab count={u?.rows.used ?? 0} onAdd={() => setAdding(true)} />
        </TabsContent>
        <TabsContent value="info">
          <BusinessInfo />
        </TabsContent>
        <TabsContent value="test">
          <TestTab />
        </TabsContent>
      </Tabs>

      <AddKnowledgeDialog
        open={adding}
        onOpenChange={setAdding}
        onAdded={() => {
          qc.invalidateQueries({ queryKey: ['knowledge-sources'] });
          qc.invalidateQueries({ queryKey: ['products'] });
          setTab('sources');
        }}
      />
    </div>
  );
}
