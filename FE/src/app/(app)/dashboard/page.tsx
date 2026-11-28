"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { BedDouble, CalendarCheck, LogIn, LogOut, Percent, Wallet, Plus, Banknote, TrendingUp } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { fmtDate, inr, range, SOURCES } from "@/lib/format";
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, StatusBadge } from "@/components/ui";

type Brief = { id: number; code: string; guest: string; rooms: string[]; check_in: string; check_out: string; status: string; balance: string };
type Dash = {
  rooms: { total: number; occupied: number; available: number; dirty: number; maintenance: number };
  occupancy_rate: number; arrivals_today: number; departures_today: number; in_house: number;
  revenue_today: string; revenue_month: string; adr: number; revpar: number; pending_payments: string;
  series: { date: string; revenue: string; occupancy: number; rooms_sold: number }[];
  sources: { source: string; n: number }[];
  arrivals: Brief[]; departures: Brief[]; recent: Brief[];
};

function List({ title, items, empty, href }: { title: string; items: Brief[]; empty: string; href: string }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-display font-bold">{title}</h3>
        <Link href={href} className="text-xs font-semibold text-emerald">View all</Link>
      </div>
      {items.length === 0 ? <p className="py-6 text-center text-sm text-muted">{empty}</p> : (
        <ul className="divide-y divide-line">
          {items.slice(0, 6).map((r) => (
            <li key={r.id}>
              <Link href={`/reservations/${r.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:opacity-80">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{r.guest}</div>
                  <div className="text-xs text-muted">Room {r.rooms.join(", ")} · {range(r.check_in, r.check_out)}</div>
                </div>
                <StatusBadge status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Dashboard() {
  const { user, propertyId } = useApp();
  const q = useQuery({ queryKey: ["dashboard", propertyId], queryFn: () => api<Dash>("/reports/dashboard/", { params: { property: propertyId } }), refetchInterval: 30_000 });
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader title={`${greet}, ${user?.name.split(" ")[0]}`} subtitle="Your hotel at a glance — updates automatically."
        actions={<>
          {can(user, "frontdesk.view") && <Link href="/front-desk"><Button variant="ghost"><LogIn className="h-4 w-4" />Front desk</Button></Link>}
          {can(user, "reservations.create") && <Link href="/reservations/new"><Button><Plus className="h-4 w-4" />New booking</Button></Link>}
        </>} />
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.isLoading && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>}
      {q.data && (() => {
        const d = q.data;
        return (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Occupancy" value={`${d.occupancy_rate}%`} icon={<Percent className="h-5 w-5" />} tone="emerald" hint={`${d.rooms.occupied} of ${d.rooms.total} rooms`} />
              <StatCard label="Available rooms" value={d.rooms.available} icon={<BedDouble className="h-5 w-5" />} tone="navy" hint={`${d.rooms.dirty} to clean · ${d.rooms.maintenance} unavailable`} />
              <StatCard label="Arrivals today" value={d.arrivals_today} icon={<LogIn className="h-5 w-5" />} tone="info" />
              <StatCard label="Departures today" value={d.departures_today} icon={<LogOut className="h-5 w-5" />} tone="gold" />
              <StatCard label="Revenue today" value={inr(d.revenue_today)} icon={<Banknote className="h-5 w-5" />} tone="emerald" hint="Payments received" />
              <StatCard label="Revenue this month" value={inr(d.revenue_month)} icon={<TrendingUp className="h-5 w-5" />} tone="navy" />
              <StatCard label="ADR · RevPAR" value={`${inr(d.adr)} · ${inr(d.revpar)}`} icon={<CalendarCheck className="h-5 w-5" />} tone="info" hint="Today" />
              <StatCard label="Pending payments" value={inr(d.pending_payments)} icon={<Wallet className="h-5 w-5" />} tone={Number(d.pending_payments) > 0 ? "danger" : "emerald"} hint={`${d.in_house} in-house guests`} />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-5 lg:col-span-2">
                <h3 className="font-display font-bold">Revenue — last 14 days</h3>
                <div className="mt-4 h-64">
                  <ResponsiveContainer>
                    <AreaChart data={d.series.map((s) => ({ ...s, revenue: Number(s.revenue), label: fmtDate(s.date) }))}>
                      <defs><linearGradient id="rv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#15966A" stopOpacity={0.3} /><stop offset="100%" stopColor="#15966A" stopOpacity={0} /></linearGradient></defs>
                      <CartesianGrid stroke="#e7ecef" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#718096" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "#718096" }} tickLine={false} axisLine={false} width={50} />
                      <Tooltip formatter={(v) => inr(Number(v))} />
                      <Area dataKey="revenue" name="Revenue" stroke="#15966A" strokeWidth={2.5} fill="url(#rv)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card className="p-5">
                <h3 className="font-display font-bold">Booking sources</h3>
                {d.sources.length === 0 ? <p className="py-10 text-center text-sm text-muted">No bookings in this period.</p> : (
                  <ul className="mt-4 space-y-3">
                    {d.sources.sort((a, b) => b.n - a.n).map((s) => {
                      const total = d.sources.reduce((a, b) => a + b.n, 0);
                      return (
                        <li key={s.source}>
                          <div className="mb-1 flex justify-between text-sm"><span>{SOURCES[s.source] || s.source}</span><b>{s.n}</b></div>
                          <div className="h-2 rounded-full bg-canvas"><div className="h-2 rounded-full bg-emerald" style={{ width: `${(s.n / total) * 100}%` }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>

            <Card className="p-5">
              <h3 className="font-display font-bold">Occupancy — last 14 days</h3>
              <div className="mt-4 h-48">
                <ResponsiveContainer>
                  <BarChart data={d.series.map((s) => ({ ...s, label: fmtDate(s.date) }))}>
                    <CartesianGrid stroke="#e7ecef" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#718096" }} tickLine={false} axisLine={false} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#718096" }} tickLine={false} axisLine={false} width={42} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Bar dataKey="occupancy" name="Occupancy" fill="#142B4A" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <div className="grid gap-4 lg:grid-cols-3">
              <List title="Today's arrivals" items={d.arrivals} empty="No arrivals pending today." href="/front-desk" />
              <List title="Today's departures" items={d.departures} empty="No departures pending today." href="/front-desk" />
              <List title="Recent reservations" items={d.recent} empty="No reservations yet." href="/reservations" />
            </div>
            {d.rooms.total === 0 && <Card><EmptyState title="No rooms yet" text="Add rooms to start taking bookings." action={<Link href="/rooms"><Button>Add rooms</Button></Link>} /></Card>}
          </div>
        );
      })()}
    </>
  );
}
