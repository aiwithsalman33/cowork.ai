'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  CalendarCheck,
  ChevronsLeft,
  ChevronsRight,
  CreditCard,
  Crown,
  FileText,
  LayoutDashboard,
  KeyRound,
  LogOut,
  Menu,
  MessagesSquare,
  Plug,
  ScrollText,
  Shield,
  TicketPercent,
  UserX,
  Users,
  X,
  type LucideIcon,
  Workflow,
  UserPlus,
} from 'lucide-react';
import type { MeDTO } from '@cowork/shared/types';
import { BRAND } from '@cowork/shared/brand';
import { Logo } from './brand';
import { CommandPalette } from './command-palette';
import { ChangePasswordDialog } from './change-password-dialog';
import { UsagePill } from './usage-pill';
import { Button } from './ui/button';
import { Avatar } from './ui/misc';
import { Tooltip } from './ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { get, post } from '@/lib/api';
import { usePublicPlans } from '@/lib/plans';
import { cn } from '@/lib/utils';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** heading shown above this item in the sidebar */
  group?: string;
  /** only shown when this v2 feature flag is on */
  feature?: keyof MeDTO['features'];
}

export const TENANT_NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Home' },
  { href: '/conversations', label: 'Conversations', icon: MessagesSquare, group: 'Inbox' },
  { href: '/flows', label: 'Flows', icon: Workflow, group: 'Automation' },
  { href: '/agent', label: 'Agent', icon: Bot, group: 'AI Agent' },
  { href: '/knowledge', label: 'Knowledge', icon: BookOpen },
  { href: '/leads', label: 'Leads', icon: UserPlus, group: 'Customers' },
  { href: '/appointments', label: 'Appointments', icon: CalendarCheck },
  { href: '/learning', label: 'Learning', icon: Brain },
  { href: '/integrations', label: 'Integrations', icon: Plug, group: 'Settings' },
  { href: '/billing', label: 'Billing', icon: CreditCard },
  { href: '/logs', label: 'Logs', icon: ScrollText },
  { href: '/docs', label: 'Help', icon: FileText },
];

export const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Overview', icon: BarChart3 },
  { href: '/admin/users', label: 'Users', icon: Users, group: 'Customers' },
  { href: '/admin/plans', label: 'Plans & pricing', icon: Crown },
  { href: '/admin/coupons', label: 'Coupons & affiliates', icon: TicketPercent },
  { href: '/admin/contacts', label: 'Contact messages', icon: MessagesSquare },
  { href: '/admin/requests', label: 'Integration requests', icon: Plug },
  { href: '/admin/skills', label: 'Skill library', icon: Bot, group: 'Platform' },
  { href: '/admin/flags', label: 'Feature flags', icon: Shield },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
];

function useCountdown(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'expired';
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
}

/** Expired plan: a red bar above everything (an active trial is a pill in the top bar). */
function ExpiredBanner({ me }: { me: MeDTO }) {
  if (me.role === 'ADMIN' && !me.impersonatedBy) return null;
  if (me.planActive) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-danger px-4 py-2 text-center text-sm text-white"
    >
      <span>
        {me.plan === 'TRIAL'
          ? 'Your free trial has ended. Choose a plan to keep your agent replying.'
          : 'Your plan has expired. Renew it to keep your agent replying.'}
      </span>
      <Link
        href="/billing"
        className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-danger shadow-sm hover:bg-white/90"
      >
        {me.plan === 'TRIAL' ? 'Choose a plan' : 'Renew'}
      </Link>
    </div>
  );
}

function TrialPill({ me }: { me: MeDTO }) {
  const left = useCountdown(me.trialEndsAt);
  if (me.plan !== 'TRIAL' || !me.planActive || !left || left === 'expired') return null;
  return (
    <Link
      href="/billing"
      className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200 transition-colors hover:bg-amber-100 md:inline-flex"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden /> Trial · {left} left
    </Link>
  );
}

function MaintenanceBanner() {
  const { data } = useQuery({
    queryKey: ['platform-status'],
    queryFn: () => get<{ readOnly: boolean }>('/public/status'),
    refetchInterval: 60_000,
  });
  if (!data?.readOnly) return null;
  return (
    <div role="status" className="bg-warning px-4 py-2 text-center text-sm font-medium text-black">
      Maintenance in progress: you can look around, but saving is paused for a few minutes.
    </div>
  );
}

function ImpersonationBanner({ me }: { me: MeDTO }) {
  const qc = useQueryClient();
  const router = useRouter();
  if (!me.impersonatedBy) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-sm font-medium text-black">
      <UserX className="h-4 w-4" />
      Viewing as {me.email} (admin: {me.impersonatedBy.email})
      <button
        className="rounded-md bg-black/80 px-3 py-1 text-xs text-white hover:bg-black"
        onClick={async () => {
          await post('/auth/impersonation/exit');
          qc.clear();
          router.replace('/admin/users');
        }}
      >
        Exit
      </button>
    </div>
  );
}

function NavLinks({
  items,
  collapsed,
  onNavigate,
}: {
  items: NavItem[];
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {items.map(({ href, label, icon: Icon, group }) => {
        const active =
          href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <div key={href}>
            {group &&
              (collapsed ? (
                <div className="mx-3 my-2 border-t" />
              ) : (
                <div className="px-3 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80">
                  {group}
                </div>
              ))}
            <Tooltip content={label} disabled={!collapsed}>
              <Link
                href={href}
                onClick={onNavigate}
                className={cn(
                  'group flex h-10 items-center gap-3 rounded-full px-3.5 text-[14px] font-medium transition-colors duration-150',
                  active
                    ? 'bg-primary-tint font-semibold text-primary ring-1 ring-primary/10'
                    : 'text-foreground/70 hover:bg-surface-muted hover:text-foreground',
                  collapsed && 'justify-center px-0',
                )}
              >
                <Icon
                  className={cn(
                    'h-[18px] w-[18px] shrink-0',
                    active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                  strokeWidth={1.75}
                />
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            </Tooltip>
          </div>
        );
      })}
    </nav>
  );
}

export function AppShell({ me, nav, children }: { me: MeDTO; nav: NavItem[]; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const items = nav.filter((n) => !n.feature || me.features?.[n.feature]);
  const router = useRouter();
  const qc = useQueryClient();
  const isAdminArea = nav === ADMIN_NAV;
  const pathname = usePathname();
  const livePlans = usePublicPlans();
  const planName = (id: string) => livePlans.find((p) => p.id === id)?.name ?? id;
  const current = nav.findLast((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('pa_sidebar') === '1');
    } catch {
      /* storage unavailable (private mode) */
    }
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('pa_sidebar', c ? '0' : '1');
      } catch {
        /* storage unavailable (private mode) */
      }
      return !c;
    });
  };

  async function logout() {
    await post('/auth/logout').catch(() => null);
    qc.clear();
    router.replace('/login');
  }

  const userMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex cursor-pointer items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Avatar name={me.name} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-foreground">
          <div className="truncate font-semibold">{me.name}</div>
          <div className="truncate text-xs font-normal text-muted-foreground">{me.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {me.role === 'ADMIN' && !me.impersonatedBy && (
          <DropdownMenuItem onClick={() => router.push(isAdminArea ? '/dashboard' : '/admin')}>
            <Shield /> {isAdminArea ? 'My dashboard' : 'Admin panel'}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => router.push('/billing')}>
          <CreditCard /> Billing
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setPwOpen(true)}>
          <KeyRound /> Change password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout} className="text-destructive focus:text-destructive">
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <MaintenanceBanner />
      <ImpersonationBanner me={me} />
      {!isAdminArea && <ExpiredBanner me={me} />}
      <div className="flex flex-1">
        {/* desktop sidebar */}
        <aside
          className={cn(
            'sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-white transition-[width] duration-200 lg:flex',
            collapsed ? 'w-[76px]' : 'w-[248px]',
          )}
        >
          <div className={cn('px-5 pb-2 pt-5', collapsed && 'flex justify-center px-0')}>
            <Logo collapsed={collapsed} />
            {!collapsed && (
              <div className="mt-3 truncate rounded-xl bg-surface-muted px-3 py-2 text-xs">
                <div className="truncate font-semibold text-foreground">
                  {isAdminArea ? 'Admin panel' : `${me.name}’s workspace`}
                </div>
                <div className="truncate text-muted-foreground">
                  {isAdminArea ? BRAND.name : `${planName(me.plan)} plan`}
                </div>
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-2 scrollbar-thin">
            <NavLinks items={items} collapsed={collapsed} />
          </div>
          <div className="border-t p-3">
            <button
              onClick={toggle}
              className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-sm text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <ChevronsRight className="h-4 w-4" />
              ) : (
                <>
                  <ChevronsLeft className="h-4 w-4" /> Collapse
                </>
              )}
            </button>
          </div>
        </aside>

        {/* mobile drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar shadow-xl">
              <div className="flex h-16 items-center justify-between px-4">
                <Logo />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                >
                  <X />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2">
                <NavLinks items={items} collapsed={false} onNavigate={() => setMobileOpen(false)} />
              </div>
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-white/85 px-4 backdrop-blur sm:px-6 lg:px-8">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu />
            </Button>
            <div className="lg:hidden">
              <Logo collapsed />
            </div>
            <div className="min-w-0 flex-1 truncate text-[15px] font-semibold">{current?.label}</div>
            <CommandPalette items={items} />
            {!isAdminArea && <TrialPill me={me} />}
            {!isAdminArea && <UsagePill planName={planName(me.plan)} />}
            <div id="notifications-slot" />
            {userMenu}
            <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
          </header>
          <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-16 pt-8 sm:px-6 lg:px-10">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

export function ShellLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Logo collapsed />
        <div className="h-1 w-24 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/3 animate-[pulse_1s_ease-in-out_infinite] rounded-full bg-primary" />
        </div>
      </div>
    </div>
  );
}

export function ShellUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <Logo collapsed />
      <h1 className="text-lg font-semibold">Can’t reach the server</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        It may be restarting after an update. You are still signed in.
      </p>
      <Button onClick={onRetry}>Try again</Button>
    </div>
  );
}
