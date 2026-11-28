"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { LogIn, LogOut, Plus, Users } from "lucide-react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { inr, range, todayIso } from "@/lib/format";
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, toast } from "@/components/ui";
import type { Reservation } from "../reservations/page";

function Row({ r, kind }: { r: Reservation; kind: "arrive" | "depart" | "inhouse" }) {
  const qc = useQueryClient();
  const done = () => { qc.invalidateQueries(); };
  const checkIn = useMutation({
    mutationFn: (force?: boolean) => api(`/reservations/${r.id}/check-in/`, { method: "POST", body: { force } }),
    onSuccess: () => { toast.ok(`${r.guest_name} checked in`); done(); }, onError: (e: Error) => toast.err(e.message),
  });
  // one-tap checkout: settle outstanding balance in cash, then check out
  const checkOut = useMutation({
    mutationFn: async (method: string) => {
      if (Number(r.balance) > 0) await api(`/reservations/${r.id}/add-payment/`, { method: "POST", body: { amount: r.balance, method, category: "settlement" } });
      return api(`/reservations/${r.id}/check-out/`, { method: "POST", body: {} });
    },
    onSuccess: () => { toast.ok(`${r.guest_name} checked out`); done(); }, onError: (e: Error) => { toast.err(e.message); done(); },
  });
  const bal = Number(r.balance);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <Link href={`/reservations/${r.id}`} className="min-w-0 hover:opacity-80">
        <div className="font-semibold">{r.guest_name} <span className="text-xs font-normal text-muted">· {r.code}</span></div>
        <div className="text-xs text-muted">Room {r.rooms.map((x) => x.room_number).join(", ")} · {range(r.check_in_date, r.check_out_date)}{bal > 0 && <span className="font-semibold text-danger"> · Due {inr(bal)}</span>}</div>
      </Link>
      <div className="flex gap-2">
        {kind === "arrive" && can(useApp.getState().user, "frontdesk.checkin") && <Button size="sm" loading={checkIn.isPending} onClick={() => checkIn.mutate(false)}><LogIn className="h-3.5 w-3.5" />Check in</Button>}
        {kind !== "arrive" && can(useApp.getState().user, "frontdesk.checkout") && (
          <>
            <Link href={`/reservations/${r.id}`}><Button size="sm" variant="ghost">Folio</Button></Link>
            <Button size="sm" variant="dark" loading={checkOut.isPending} onClick={() => checkOut.mutate("cash")}><LogOut className="h-3.5 w-3.5" />{bal > 0 ? "Settle cash & check out" : "Check out"}</Button>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, icon, q, kind, empty }: { title: string; icon: React.ReactNode; q: ReturnType<typeof useQuery<Paged<Reservation>>>; kind: "arrive" | "depart" | "inhouse"; empty: string }) {
  return (
    <Card className="p-5">
      <h3 className="font-display mb-1 flex items-center gap-2 font-bold">{icon}{title}<span className="rounded-full bg-canvas px-2 py-0.5 text-xs text-muted">{q.data?.count ?? 0}</span></h3>
      {q.isLoading ? <Skeleton className="mt-3 h-24" /> : q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> :
        q.data!.results.length === 0 ? <EmptyState title={empty} /> :
          <div className="divide-y divide-line">{q.data!.results.map((r) => <Row key={r.id} r={r} kind={kind} />)}</div>}
    </Card>
  );
}

export default function FrontDesk() {
  const { user, propertyId } = useApp();
  const t = todayIso();
  const base = { property: propertyId, page_size: 50 };
  const arrivals = useQuery({ queryKey: ["fd-arrivals", propertyId], queryFn: () => api<Paged<Reservation>>("/reservations/", { params: { ...base, arriving: t } }), refetchInterval: 20_000 });
  const departures = useQuery({ queryKey: ["fd-departures", propertyId], queryFn: () => api<Paged<Reservation>>("/reservations/", { params: { ...base, departing: t } }), refetchInterval: 20_000 });
  const inhouse = useQuery({ queryKey: ["fd-inhouse", propertyId], queryFn: () => api<Paged<Reservation>>("/reservations/", { params: { ...base, in_house: 1 } }), refetchInterval: 20_000 });
  return (
    <>
      <PageHeader title="Smart Front Desk" subtitle="Arrivals, departures and in-house guests — handled in one tap."
        actions={can(user, "reservations.create") && <Link href="/reservations/new"><Button><Plus className="h-4 w-4" />Walk-in / new booking</Button></Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Arriving today" value={arrivals.data?.count ?? "–"} tone="info" />
        <StatCard label="Departing today" value={departures.data?.count ?? "–"} tone="gold" />
        <StatCard label="In-house" value={inhouse.data?.count ?? "–"} tone="emerald" />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Arrivals" icon={<LogIn className="h-4 w-4 text-info" />} q={arrivals} kind="arrive" empty="No arrivals waiting" />
        <Section title="Departures" icon={<LogOut className="h-4 w-4 text-[#b9801c]" />} q={departures} kind="depart" empty="No departures due today" />
      </div>
      <div className="mt-6"><Section title="In-house guests" icon={<Users className="h-4 w-4 text-emerald" />} q={inhouse} kind="inhouse" empty="No guests in-house" /></div>
    </>
  );
}
