"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { CalendarRange, Plus, Search } from "lucide-react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { inr, range, SOURCES } from "@/lib/format";
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton, StatusBadge } from "@/components/ui";

export type Reservation = {
  id: number; code: string; guest: number; guest_name: string; guest_phone: string; source: string; status: string;
  check_in_date: string; check_out_date: string; nights: number; adults: number; children: number;
  room_total: string; discount: string; tax_total: string; total: string; balance: string; notes: string;
  rooms: { id: number; room: number; room_number: string; room_type: string; rate: string }[];
};

export default function Reservations() {
  const { user, propertyId } = useApp();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["reservations", propertyId, search, status, page],
    queryFn: () => api<Paged<Reservation>>("/reservations/", { params: { property: propertyId, search, status, page, ordering: "-created_at" } }),
    placeholderData: (p) => p,
  });
  const pages = q.data ? Math.ceil(q.data.count / 25) : 1;
  return (
    <>
      <PageHeader title="Reservations" subtitle="Search, track and manage every booking."
        actions={<>
          <Link href="/reservations/calendar"><Button variant="ghost"><CalendarRange className="h-4 w-4" />Timeline</Button></Link>
          {can(user, "reservations.create") && <Link href="/reservations/new"><Button><Plus className="h-4 w-4" />New reservation</Button></Link>}
        </>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted" />
          <Input className="pl-10" placeholder="Search code, guest, phone or room…" aria-label="Search reservations" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select aria-label="Status" className="w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {["confirmed", "checked_in", "checked_out", "cancelled", "no_show"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
        </Select>
      </div>
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      <Card className="overflow-hidden">
        {q.isLoading ? <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> :
          q.data?.results.length === 0 ? <EmptyState title="No reservations found" text="Create your first reservation or change the filters." /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted">
                  <tr>{["Reservation", "Guest", "Rooms", "Stay", "Source", "Total", "Balance", "Status"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {q.data?.results.map((r) => (
                    <tr key={r.id} className="hover:bg-canvas/60">
                      <td className="px-4 py-3 font-semibold"><Link href={`/reservations/${r.id}`} className="text-emerald hover:underline">{r.code}</Link></td>
                      <td className="px-4 py-3"><div className="font-medium">{r.guest_name}</div><div className="text-xs text-muted">{r.guest_phone}</div></td>
                      <td className="px-4 py-3">{r.rooms.map((x) => x.room_number).join(", ")}</td>
                      <td className="px-4 py-3">{range(r.check_in_date, r.check_out_date)} <span className="text-muted">· {r.nights}n</span></td>
                      <td className="px-4 py-3">{SOURCES[r.source]}</td>
                      <td className="px-4 py-3 font-semibold">{inr(r.total)}</td>
                      <td className={Number(r.balance) > 0 ? "px-4 py-3 font-semibold text-danger" : "px-4 py-3 text-muted"}>{inr(r.balance)}</td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {q.data && pages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
            <span className="text-muted">{q.data.count} reservations</span>
            <div className="flex gap-2"><Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="py-1.5">{page} / {pages}</span><Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>
          </div>
        )}
      </Card>
    </>
  );
}
