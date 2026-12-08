'use client';
import '@xyflow/react/dist/style.css';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { FlowDTO } from '@cowork/shared/flows';
import { Skeleton } from '@/components/ui/misc';
import { FlowEditorShell } from '@/components/flows/flow-editor-shell';
import { get } from '@/lib/api';

/** Editing needs at least 1024 px; smaller screens get a read-only view. */
function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function FlowEditorPage() {
  const { id } = useParams<{ id: string }>();
  const wide = useWide();
  const { data } = useQuery({
    queryKey: ['flow', id],
    queryFn: () => get<{ flow: FlowDTO }>(`/flows/${id}`),
    staleTime: Infinity,
  });
  if (!data)
    return (
      <div className="flex h-[100dvh] flex-col gap-3 bg-[#F7FAF8] p-4">
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="flex-1 rounded-2xl" />
      </div>
    );
  return <FlowEditorShell key={data.flow.id} flow={data.flow} readOnly={!wide} />;
}
