'use client';
import { PageHeader } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BusinessInfo } from '@/components/knowledge/business-info';
import { DocumentsTab } from '@/components/knowledge/documents-tab';
import { TestTab } from '@/components/knowledge/test-tab';
import { useMe } from '@/lib/hooks';

export default function KnowledgePage() {
  const { data: me } = useMe();
  const docs = !!me?.features?.knowledge_docs;
  return (
    <div>
      <PageHeader
        title="Knowledge"
        description="Everything your agent knows about your business."
        breadcrumbs={[{ label: 'AI Agent' }, { label: 'Knowledge' }]}
      />
      {docs ? (
        <Tabs defaultValue="info">
          <TabsList variant="underline">
            <TabsTrigger value="info">Business info</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="test">Test</TabsTrigger>
          </TabsList>
          <TabsContent value="info">
            <BusinessInfo />
          </TabsContent>
          <TabsContent value="documents">
            <DocumentsTab />
          </TabsContent>
          <TabsContent value="test">
            <TestTab />
          </TabsContent>
        </Tabs>
      ) : (
        <BusinessInfo />
      )}
    </div>
  );
}
