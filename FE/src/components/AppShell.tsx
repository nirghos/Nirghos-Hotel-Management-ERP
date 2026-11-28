"use client";
import clsx from "clsx";
import {
  BedDouble, CalendarDays, ClipboardList, ConciergeBell, LayoutDashboard, LogOut, Menu, Sparkles, Users, X,
  UtensilsCrossed, Boxes, ShoppingCart, Landmark, Receipt, UserCog, Wrench, Megaphone, BarChart3, Settings, Lock,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, tokens, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate } from "@/lib/format";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard.view" },
  { href: "/front-desk", label: "Front Desk", icon: ConciergeBell, perm: "frontdesk.view" },
  { href: "/reservations", label: "Reservations", icon: CalendarDays, perm: "reservations.view" },
  { href: "/rooms", label: "Rooms", icon: BedDouble, perm: "rooms.view" },
  { href: "/guests", label: "Guests", icon: Users, perm: "guests.view" },
  { href: "/housekeeping", label: "Housekeeping", icon: Sparkles, perm: "housekeeping.view" },
];
const SOON = [
  { label: "Restaurant & POS", icon: UtensilsCrossed }, { label: "Inventory", icon: Boxes }, { label: "Purchase", icon: ShoppingCart },
  { label: "Finance", icon: Landmark }, { label: "Invoices", icon: Receipt }, { label: "Employees", icon: UserCog },
  { label: "Maintenance", icon: Wrench }, { label: "Marketing", icon: Megaphone }, { label: "Reports", icon: BarChart3 }, { label: "Settings", icon: Settings },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const user = useApp((s) => s.user);
  return (
    <nav className="flex h-full flex-col px-4 py-6" aria-label="Main">
      <Link href="/dashboard" className="mb-8 flex items-center gap-3 px-2" onClick={onNavigate}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/nirghos-icon.svg" alt="" className="h-10 w-10" />
        <div className="leading-tight">
          <div className="font-display text-lg font-extrabold text-navy">Nirghos</div>
          <div className="text-[11px] font-medium text-muted">Hotel Management ERP</div>
        </div>
      </Link>
      <div className="space-y-1">
        {NAV.filter((n) => can(user, n.perm)).map((n) => {
          const active = path === n.href || path.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
              className={clsx("flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium transition",
                active ? "bg-navy text-white shadow-[0_8px_20px_-8px_rgba(20,43,74,.7)]" : "text-muted hover:bg-canvas hover:text-ink")}>
              <n.icon className="h-5 w-5" />{n.label}
            </Link>
          );
        })}
      </div>
      <div className="mb-2 mt-7 px-4 text-[11px] font-bold uppercase tracking-wider text-muted/70">Coming next</div>
      <div className="scroll-thin flex-1 space-y-0.5 overflow-y-auto">
        {SOON.map((n) => (
          <div key={n.label} className="flex cursor-not-allowed items-center gap-3 rounded-xl px-4 py-2 text-sm text-muted/60" title="This module is on the roadmap">
            <n.icon className="h-4 w-4" />{n.label}<Lock className="ml-auto h-3 w-3" />
          </div>
        ))}
      </div>
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, propertyId, hydrate, setProperty } = useApp();
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    hydrate();
    if (!tokens.access) router.replace("/login");
    else setReady(true);
  }, [hydrate, router]);

  const props = useQuery({
    queryKey: ["properties"], enabled: ready && !!user,
    queryFn: () => api<Paged<{ id: number; name: string; code: string }>>("/properties/"),
  });
  useEffect(() => {
    const list = props.data?.results;
    if (list?.length && (!propertyId || !list.some((p) => p.id === propertyId))) setProperty(list[0].id);
  }, [props.data, propertyId, setProperty]);

  if (!ready || !user) return <div className="grid h-screen place-items-center text-muted">Loading…</div>;

  const logout = () => { tokens.clear(); router.replace("/login"); };

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[270px] shrink-0 border-r border-line bg-white lg:block"><Sidebar /></aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy/40" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-72 bg-white"><Sidebar onNavigate={() => setOpen(false)} /></aside>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white/90 px-4 py-3 backdrop-blur md:px-8">
          <button className="rounded-lg p-2 hover:bg-canvas lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <select aria-label="Property" value={propertyId ?? ""} onChange={(e) => setProperty(Number(e.target.value))}
            className="max-w-[220px] rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink">
            {props.data?.results.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="hidden text-sm text-muted md:inline">{fmtDate(new Date().toISOString().slice(0, 10), { weekday: "long", day: "numeric", month: "long" })}</span>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right leading-tight sm:block">
              <div className="text-sm font-semibold">{user.name}</div>
              <div className="text-xs text-muted">{user.role} · {user.tenant?.name}</div>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-full bg-navy text-sm font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</div>
            <button onClick={logout} aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-danger"><LogOut className="h-5 w-5" /></button>
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] p-4 md:p-8">
          {propertyId ? children : <div className="skeleton h-64" />}
        </main>
      </div>
    </div>
  );
}
