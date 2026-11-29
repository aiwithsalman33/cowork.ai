'use client';
import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;

type Variant = 'pill' | 'underline';
const VariantCtx = React.createContext<Variant>('pill');

export function TabsList({
  className,
  variant = 'pill',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & { variant?: Variant }) {
  return (
    <VariantCtx.Provider value={variant}>
      <TabsPrimitive.List
        className={cn(
          'inline-flex max-w-full items-center overflow-x-auto text-muted-foreground scrollbar-thin',
          variant === 'pill' ? 'h-10 gap-1 rounded-xl border bg-surface p-1' : 'h-11 w-full gap-5 border-b',
          className,
        )}
        {...props}
      />
    </VariantCtx.Provider>
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const variant = React.useContext(VariantCtx);
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&_svg]:size-4',
        variant === 'pill'
          ? 'rounded-lg px-3 py-1.5 hover:text-foreground data-[state=active]:bg-primary-soft data-[state=active]:text-primary'
          : '-mb-px h-11 border-b-2 border-transparent px-0.5 hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('mt-4 focus-visible:outline-none', className)} {...props} />;
}
