'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  Mail,
  Phone,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { StatusPill } from '@/components/ui/badge';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/data';
import { get, patch } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { cn } from '@/lib/utils';

type Status = 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
type Appointment = {
  id: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  title: string;
  notes: string | null;
  startsAt: string;
  endsAt: string;
  status: Status;
  googleEventId: string | null;
};

const STATUS: Record<
  Status,
  { label: string; variant: 'success' | 'secondary' | 'danger' | 'info'; block: string }
> = {
  CONFIRMED: { label: 'Confirmed', variant: 'info', block: 'border-l-primary bg-primary-tint text-primary' },
  COMPLETED: {
    label: 'Completed',
    variant: 'success',
    block: 'border-l-emerald-700 bg-emerald-50 text-emerald-900',
  },
  CANCELLED: {
    label: 'Cancelled',
    variant: 'secondary',
    block: 'border-l-slate-400 bg-slate-50 text-slate-500 line-through',
  },
  NO_SHOW: { label: 'No-show', variant: 'danger', block: 'border-l-red-500 bg-red-50 text-red-800' },
};

const HOURS = Array.from({ length: 13 }, (_, i) => 8 + i); // 8 am – 8 pm
const ROW = 72; // px per hour
const t = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function startOfWeek(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x;
}

function WeekView({
  list,
  week,
  onOpen,
}: {
  list: Appointment[];
  week: Date;
  onOpen: (a: Appointment) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(week.getTime() + i * 86_400_000));
  const today = new Date().toDateString();
  return (
    <div className="overflow-x-auto rounded-2xl border bg-white scrollbar-thin">
      <div className="grid min-w-[760px] grid-cols-[56px_repeat(7,1fr)]">
        <div />
        {days.map((d) => (
          <div
            key={d.toISOString()}
            className={cn(
              'border-b border-l px-2 py-3 text-center',
              d.toDateString() === today && 'bg-primary-tint',
            )}
          >
            <div className="text-xs text-muted-foreground">
              {d.toLocaleDateString('en-IN', { weekday: 'short' })}
            </div>
            <div
              className={cn(
                'mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full font-display text-base font-semibold',
                d.toDateString() === today && 'bg-primary text-white',
              )}
            >
              {d.getDate()}
            </div>
          </div>
        ))}
        <div className="relative">
          {HOURS.map((h) => (
            <div
              key={h}
              style={{ height: ROW }}
              className="pr-2 text-right text-[11px] text-muted-foreground"
            >
              <span className="relative -top-2">
                {h === 12 ? '12 pm' : h > 12 ? `${h - 12} pm` : `${h} am`}
              </span>
            </div>
          ))}
        </div>
        {days.map((d) => {
          const items = list.filter((a) => new Date(a.startsAt).toDateString() === d.toDateString());
          return (
            <div key={d.toISOString()} className="relative border-l" style={{ height: HOURS.length * ROW }}>
              {HOURS.map((h) => (
                <div key={h} style={{ height: ROW }} className="border-b border-dashed border-border/70" />
              ))}
              {items.map((a) => {
                const s = new Date(a.startsAt);
                const top = Math.max(0, (s.getHours() + s.getMinutes() / 60 - HOURS[0]!) * ROW);
                const height = Math.max(
                  44,
                  ((new Date(a.endsAt).getTime() - s.getTime()) / 3_600_000) * ROW - 4,
                );
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpen(a)}
                    style={{ top: top + 2, height }}
                    className={cn(
                      'absolute inset-x-1 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-[11px] shadow-sm transition-shadow hover:shadow-md',
                      STATUS[a.status].block,
                    )}
                  >
                    <div className="truncate font-semibold">{a.customerName}</div>
                    <div className="truncate opacity-80">
                      {t(a.startsAt)} · {a.title}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ListView({ list, onOpen }: { list: Appointment[]; onOpen: (a: Appointment) => void }) {
  const groups = new Map<string, Appointment[]>();
  for (const a of list) {
    const key = new Date(a.startsAt).toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return (
    <div className="grid gap-8">
      {[...groups.entries()].map(([day, items]) => (
        <section key={day}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <CalendarDays className="h-4 w-4" /> {day}
          </h3>
          <ul className="divide-y rounded-2xl border bg-white">
            {items.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onOpen(a)}
                  className="flex w-full flex-wrap items-center gap-4 px-5 py-4 text-left hover:bg-surface-muted"
                >
                  <span className="tabular w-20 shrink-0 font-semibold">{t(a.startsAt)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{a.customerName}</span>
                    <span className="block truncate text-sm text-muted-foreground">{a.title}</span>
                  </span>
                  <StatusPill variant={STATUS[a.status].variant}>{STATUS[a.status].label}</StatusPill>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function AppointmentsPage() {
  const [view, setView] = useState<'week' | 'list'>('week');
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [open, setOpen] = useState<Appointment | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['appointments', 'all'],
    queryFn: () => get<{ appointments: Appointment[] }>('/appointments?scope=all'),
  });
  const update = useAction(
    ({ id, status }: { id: string; status: Status }) => patch(`/appointments/${id}`, { status }),
    {
      success: 'Appointment updated',
      invalidate: [['appointments']],
      onSuccess: () => setOpen(null),
    },
  );
  const all = useMemo(() => data?.appointments ?? [], [data]);
  const inWeek = all.filter((a) => {
    const s = new Date(a.startsAt).getTime();
    return s >= week.getTime() && s < week.getTime() + 7 * 86_400_000;
  });
  const upcoming = all
    .filter((a) => new Date(a.startsAt) >= new Date())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const weekLabel = `${week.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${new Date(week.getTime() + 6 * 86_400_000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div>
      <PageHeader
        title="Appointments"
        description="Bookings made by your AI agent. They also go to Google Calendar when it’s connected."
        actions={
          <div className="inline-flex rounded-full border bg-white p-1" role="tablist" aria-label="View">
            {(
              [
                ['week', 'Week', CalendarDays],
                ['list', 'List', List],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium',
                  view === id ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
        }
      />
      {isLoading ? (
        <Skeleton className="h-[560px] rounded-2xl" />
      ) : !all.length ? (
        <EmptyState
          icon={CalendarCheck}
          title="No appointments yet"
          description="Turn on the Appointment Scheduler skill and your agent will book appointments straight from chat."
        />
      ) : view === 'week' ? (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <IconButton
              label="Previous week"
              onClick={() => setWeek(new Date(week.getTime() - 7 * 86_400_000))}
            >
              <ChevronLeft />
            </IconButton>
            <IconButton label="Next week" onClick={() => setWeek(new Date(week.getTime() + 7 * 86_400_000))}>
              <ChevronRight />
            </IconButton>
            <Button variant="outline" size="sm" onClick={() => setWeek(startOfWeek(new Date()))}>
              Today
            </Button>
            <span className="ml-2 font-display text-base font-semibold">{weekLabel}</span>
            <span className="ml-auto text-sm text-muted-foreground">{inWeek.length} this week</span>
          </div>
          <WeekView list={inWeek} week={week} onOpen={setOpen} />
        </div>
      ) : upcoming.length ? (
        <ListView list={upcoming} onOpen={setOpen} />
      ) : (
        <EmptyState
          icon={CalendarCheck}
          title="No upcoming appointments"
          description="Past bookings are in the week view."
        />
      )}

      <Sheet
        open={!!open}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open?.title ?? ''}
        description={
          open
            ? new Date(open.startsAt).toLocaleString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                hour: 'numeric',
                minute: '2-digit',
              })
            : undefined
        }
      >
        {open && (
          <div className="grid gap-6">
            <div className="flex items-center gap-3">
              <StatusPill variant={STATUS[open.status].variant}>{STATUS[open.status].label}</StatusPill>
              <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                <Clock className="h-4 w-4" />{' '}
                {Math.round((new Date(open.endsAt).getTime() - new Date(open.startsAt).getTime()) / 60000)}{' '}
                min
              </span>
              {open.googleEventId && (
                <span className="text-xs text-muted-foreground">· In Google Calendar</span>
              )}
            </div>
            <div className="grid gap-2">
              <div className="font-semibold">{open.customerName}</div>
              {open.customerPhone && (
                <a
                  href={`tel:${open.customerPhone}`}
                  className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3 text-sm hover:bg-primary-tint"
                >
                  <Phone className="h-4 w-4 text-primary" /> {open.customerPhone}
                </a>
              )}
              {open.customerEmail && (
                <a
                  href={`mailto:${open.customerEmail}`}
                  className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3 text-sm hover:bg-primary-tint"
                >
                  <Mail className="h-4 w-4 text-primary" /> {open.customerEmail}
                </a>
              )}
            </div>
            {open.notes && (
              <p className="whitespace-pre-wrap rounded-xl bg-surface-muted p-4 text-sm">{open.notes}</p>
            )}
            <div className="grid gap-2">
              <div className="text-xs font-semibold text-muted-foreground">Change status</div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(STATUS) as Status[])
                  .filter((s) => s !== open.status)
                  .map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant="outline"
                      loading={update.isPending}
                      onClick={() => update.mutate({ id: open.id, status: s })}
                    >
                      Mark {STATUS[s].label.toLowerCase()}
                    </Button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
