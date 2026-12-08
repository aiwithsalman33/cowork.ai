'use client';
/** The dashboard's recharts parts, loaded with next/dynamic by the dashboard page (F3). */
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardDTO } from '@cowork/shared/types';

type Series = DashboardDTO['series'];

export function Spark({ data, k }: { data: Series; k: keyof Series[number] }) {
  return (
    <div className="h-10 w-full" aria-hidden>
      <ResponsiveContainer>
        <LineChart data={data.slice(-7)}>
          <Line
            type="monotone"
            dataKey={k}
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActivityArea({ data }: { data: Series }) {
  const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return (
    <ResponsiveContainer>
      <AreaChart data={data} margin={{ left: -24, right: 8, top: 4 }}>
        <defs>
          <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--primary)" stopOpacity={0.22} />
            <stop offset="1" stopColor="var(--primary)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0ea5e9" stopOpacity={0.18} />
            <stop offset="1" stopColor="#0ea5e9" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="date"
          tickFormatter={fmt}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          interval={6}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          labelFormatter={(l) => fmt(String(l))}
          contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', fontSize: 12 }}
        />
        <Area
          type="monotone"
          dataKey="messagesIn"
          name="From customers"
          stroke="var(--primary)"
          strokeWidth={2}
          fill="url(#gIn)"
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="messagesOut"
          name="Sent"
          stroke="#0ea5e9"
          strokeWidth={2}
          fill="url(#gOut)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
