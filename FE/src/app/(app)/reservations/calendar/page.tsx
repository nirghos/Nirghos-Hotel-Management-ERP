"use client";
import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { addDays, fmtDate, iso, todayIso } from "@/lib/format";
import { Button, Card, ErrorState, PageHeader, Select, Skeleton } from "@/components/ui";

type Cal = {
  start: string; days: number;
  rooms: { id: number; number: string; floor: string; type: string; status: string }[];
  bookings: { id: number; code: string; room: number; guest: string; status: string; source: string; check_in: string; check_out: string }[];
};
const CELL = 56;

export default function CalendarPage() {
  const { user, propertyId } = useApp();
  const router = useRouter();
  const [start, setStart] = useState(() => addDays(new Date(), -2));
  const [days, setDays] = useState(14);
  const [type, setType] = useState("");
  const s = iso(start);
  const q = useQuery({ queryKey: ["calendar", propertyId, s, days], queryFn: () => api<Cal>("/reservations/calendar/", { params: { property: propertyId, start: s, days } }) });

  const dates = Array.from({ length: days }, (_, i) => iso(addDays(start, i)));
  const idx = (d: string) => Math.round((new Date(d + "T00:00:00").getTime() - new Date(s + "T00:00:00").getTime()) / 86400000);
  const types = [...new Set(q.data?.rooms.map((r) => r.type))];
  const rooms = q.data?.rooms.filter((r) => !type || r.type === type) ?? [];
  const today = todayIso();

  return (
    <>
      <PageHeader title="Reservation Timeline" subtitle="Every room, every night. Click an empty cell to start a booking."
        actions={<>
          <Select aria-label="Room type" className="w-40" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</Select>
          <Select aria-label="Range" className="w-32" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>7 days</option><option value={14}>14 days</option><option value={30}>30 days</option></Select>
          <Button variant="ghost" onClick={() => setStart(addDays(start, -days))} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="ghost" onClick={() => setStart(addDays(new Date(), -2))}>Today</Button>
          <Button variant="ghost" onClick={() => setStart(addDays(start, days))} aria-label="Next"><ChevronRight className="h-4 w-4" /></Button>
          {can(user, "reservations.create") && <Link href="/reservations/new"><Button><Plus className="h-4 w-4" />New</Button></Link>}
        </>} />
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.isLoading && <Skeleton className="h-96" />}
      {q.data && (
        <Card className="overflow-hidden">
          <div className="scroll-thin overflow-x-auto">
            <div style={{ width: 150 + days * CELL }}>
              <div className="sticky top-0 flex border-b border-line bg-canvas text-xs">
                <div className="sticky left-0 z-20 w-[150px] shrink-0 bg-canvas px-4 py-3 font-semibold text-muted">Room</div>
                {dates.map((d) => (
                  <div key={d} style={{ width: CELL }} className={clsx("shrink-0 border-l border-line py-2 text-center", d === today && "bg-mint font-bold text-emerald-dark")}>
                    <div className="text-[10px] uppercase text-muted">{fmtDate(d, { weekday: "short" })}</div>{fmtDate(d, { day: "2-digit" })}<div className="text-[10px] text-muted">{fmtDate(d, { month: "short" })}</div>
                  </div>
                ))}
              </div>
              {rooms.map((r) => (
                <div key={r.id} className="relative flex h-14 border-b border-line">
                  <div className="sticky left-0 z-10 flex w-[150px] shrink-0 flex-col justify-center bg-white px-4">
                    <span className="font-display font-bold">{r.number}</span><span className="truncate text-[11px] text-muted">{r.type}{r.status === "maintenance" || r.status === "out_of_order" ? " · unavailable" : ""}</span>
                  </div>
                  {dates.map((d, i) => (
                    <button key={d} style={{ width: CELL }} aria-label={`Book room ${r.number} on ${d}`}
                      disabled={r.status === "maintenance" || r.status === "out_of_order" || !can(user, "reservations.create")}
                      onClick={() => router.push(`/reservations/new?room=${r.id}&in=${d}`)}
                      className={clsx("h-full shrink-0 border-l border-line hover:bg-mint/60 disabled:cursor-not-allowed disabled:bg-canvas", d === today && "bg-mint/30", i === 0 && "border-l-0")} />
                  ))}
                  {q.data.bookings.filter((b) => b.room === r.id).map((b) => {
                    const a = Math.max(idx(b.check_in), 0), z = Math.min(idx(b.check_out), days);
                    // a stay occupies noon-to-noon, so draw from half a cell
                    const left = 150 + a * CELL + (idx(b.check_in) >= 0 ? CELL / 2 : 0);
                    const width = (z - a) * CELL - (idx(b.check_in) >= 0 ? CELL / 2 : 0) + (idx(b.check_out) <= days ? CELL / 2 : 0) - 4;
                    return (
                      <Link key={b.id} href={`/reservations/${b.id}`} title={`${b.guest} · ${b.code}`} style={{ left, width: Math.max(width, 24) }}
                        className={clsx("absolute top-2 flex h-10 items-center overflow-hidden rounded-xl px-3 text-xs font-semibold text-white shadow-sm",
                          b.status === "checked_in" ? "bg-emerald" : "bg-navy")}>
                        <span className="truncate">{b.guest}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-5 border-t border-line px-4 py-3 text-xs text-muted">
            <span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-navy" />Confirmed</span>
            <span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-emerald" />Checked in</span>
            <span className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-mint" />Today</span>
          </div>
        </Card>
      )}
    </>
  );
}
