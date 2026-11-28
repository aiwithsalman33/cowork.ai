import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium [&_svg]:size-3',
  {
    variants: {
      variant: {
        default: 'bg-primary-soft text-primary',
        secondary: 'bg-surface-muted text-secondary-foreground',
        success: 'bg-primary-soft text-primary',
        warning: 'bg-amber-soft text-amber-800',
        destructive: 'bg-danger/10 text-danger',
        danger: 'bg-danger/10 text-danger',
        info: 'bg-sky-soft text-sky-800',
        violet: 'bg-violet-soft text-violet',
        teal: 'bg-teal-soft text-teal',
        outline: 'border border-border-strong text-muted-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>;

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

/** Badge with a leading status dot, e.g. "● Connected". */
export function StatusPill({
  variant = 'success',
  children,
  className,
}: {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Badge variant={variant} className={className}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </Badge>
  );
}
