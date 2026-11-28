"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, inr, range, SOURCES } from "@/lib/format";
import { Button, Card, Confirm, ErrorState, Field, Input, PageHeader, Select, Skeleton, StatusBadge, toast } from "@/components/ui";
import type { Reservation } from "../page";

type Folio = { room_charges: string; extra_charges: string; payments: string; balance: string; discount: string; tax_total: string; room_total: string;
  entries: { id: number; kind: string; category: string; description: string; amount: string; method: string; created_at: string }[] };

export default function ReservationDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const res = useQuery({ queryKey: ["reservation", id], queryFn: () => api<Reservation>(`/reservations/${id}/`) });
  const folio = useQuery({ queryKey: ["folio", id], queryFn: () => api<Folio>(`/reservations/${id}/folio/`) });
  const [pay, setPay] = useState({ amount: "", method: "cash" });
  const [chg, setChg] = useState({ amount: "", description: "", category: "food" });
  const [confirm, setConfirm] = useState<null | "cancel" | "no-show">(null);

  const refresh = () => { qc.invalidateQueries({ queryKey: ["reservation", id] }); qc.invalidateQueries({ queryKey: ["folio", id] }); qc.invalidateQueries({ queryKey: ["reservations"] }); qc.invalidateQueries({ queryKey: ["rooms"] }); };
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: object }) => api(`/reservations/${id}/${path}/`, { method: "POST", body: body || {} }),
    onSuccess: (_d, v) => { toast.ok("Done"); refresh(); if (v.path === "add-payment") setPay({ ...pay, amount: "" }); if (v.path === "add-charge") setChg({ ...chg, amount: "", description: "" }); setConfirm(null); },
    onError: (e: Error) => { toast.err(e.message); setConfirm(null); },
  });

  if (res.isLoading) return <Skeleton className="h-96" />;
  if (res.isError || !res.data) return <ErrorState error={res.error} retry={() => res.refetch()} />;
  const r = res.data;
  const f = folio.data;
  const active = r.status === "confirmed" || r.status === "checked_in";

  return (
    <>
      <PageHeader title={r.code} subtitle={`${r.guest_name} · ${range(r.check_in_date, r.check_out_date)} · ${r.nights} night(s)`}
        actions={<>
          <StatusBadge status={r.status} />
          {r.status === "confirmed" && <Button onClick={() => act.mutate({ path: "check-in" })} loading={act.isPending}>Check in</Button>}
          {r.status === "checked_in" && <Button variant="dark" onClick={() => act.mutate({ path: "check-out" })} loading={act.isPending}>Check out</Button>}
          {r.status === "confirmed" && <Button variant="ghost" onClick={() => setConfirm("no-show")}>No-show</Button>}
          {r.status === "confirmed" && <Button variant="danger" onClick={() => setConfirm("cancel")}>Cancel</Button>}
        </>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h3 className="font-display mb-3 font-bold">Stay details</h3>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div><dt className="text-muted">Guest</dt><dd className="font-semibold">{r.guest_name}</dd><dd className="text-xs text-muted">{r.guest_phone}</dd></div>
              <div><dt className="text-muted">Arrival</dt><dd className="font-semibold">{fmtDate(r.check_in_date, { day: "numeric", month: "short", year: "numeric" })}</dd></div>
              <div><dt className="text-muted">Departure</dt><dd className="font-semibold">{fmtDate(r.check_out_date, { day: "numeric", month: "short", year: "numeric" })}</dd></div>
              <div><dt className="text-muted">Guests</dt><dd className="font-semibold">{r.adults} adult(s), {r.children} child(ren)</dd></div>
              <div><dt className="text-muted">Source</dt><dd className="font-semibold">{SOURCES[r.source]}</dd></div>
              <div><dt className="text-muted">Notes</dt><dd>{r.notes || "—"}</dd></div>
            </dl>
            <table className="mt-5 w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-2">Room</th><th>Type</th><th className="text-right">Rate / night</th><th className="text-right">GST</th></tr></thead>
              <tbody className="divide-y divide-line">{r.rooms.map((x) => <tr key={x.id}><td className="py-2.5 font-bold">{x.room_number}</td><td>{x.room_type}</td><td className="text-right">{inr(x.rate)}</td><td className="text-right text-muted">{(x as { tax_percent?: string }).tax_percent}%</td></tr>)}</tbody>
            </table>
          </Card>
          <Card className="p-5">
            <h3 className="font-display mb-3 font-bold">Folio</h3>
            {!f ? <Skeleton className="h-24" /> : f.entries.length === 0 ? <p className="text-sm text-muted">No payments or extra charges yet.</p> : (
              <table className="w-full text-sm"><tbody className="divide-y divide-line">
                {f.entries.map((e) => (
                  <tr key={e.id}><td className="py-2.5 text-muted">{fmtDate(e.created_at)}</td><td className="capitalize">{e.description || e.category}</td>
                    <td className="capitalize text-muted">{e.method}</td>
                    <td className={`text-right font-semibold ${e.kind === "payment" ? "text-emerald" : e.kind === "refund" ? "text-danger" : ""}`}>{e.kind === "payment" ? "−" : e.kind === "refund" ? "+" : ""}{inr(e.amount)}</td></tr>
                ))}
              </tbody></table>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-display mb-3 font-bold">Billing</h3>
            {f && <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Rooms</dt><dd>{inr(f.room_total)}</dd></div>
              {Number(f.discount) > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd>− {inr(f.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">GST</dt><dd>{inr(f.tax_total)}</dd></div>
              {Number(f.extra_charges) > 0 && <div className="flex justify-between"><dt className="text-muted">Extra charges</dt><dd>{inr(f.extra_charges)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{inr(Number(f.room_charges) + Number(f.extra_charges))}</dd></div>
              <div className="flex justify-between text-emerald"><dt>Paid</dt><dd>{inr(f.payments)}</dd></div>
              <div className={`flex justify-between text-lg font-extrabold ${Number(f.balance) > 0 ? "text-danger" : "text-emerald"}`}><dt>Balance</dt><dd>{inr(f.balance)}</dd></div>
            </dl>}
          </Card>
          {active && (
            <>
              <Card className="p-5">
                <h3 className="font-display mb-3 font-bold">Collect payment</h3>
                <div className="space-y-3">
                  <Field label="Amount (₹)"><Input type="number" min={0} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
                  <Field label="Method"><Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{["cash", "upi", "card", "bank"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
                  <div className="flex gap-2">
                    <Button className="flex-1" disabled={!Number(pay.amount)} loading={act.isPending} onClick={() => act.mutate({ path: "add-payment", body: { amount: pay.amount, method: pay.method, category: "payment" } })}>Add payment</Button>
                    {f && Number(f.balance) > 0 && <Button variant="soft" onClick={() => setPay({ ...pay, amount: f.balance })}>Full</Button>}
                  </div>
                </div>
              </Card>
              <Card className="p-5">
                <h3 className="font-display mb-3 font-bold">Add charge</h3>
                <div className="space-y-3">
                  <Field label="Category"><Select value={chg.category} onChange={(e) => setChg({ ...chg, category: e.target.value })}>{["food", "laundry", "minibar", "transport", "other"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
                  <Field label="Description"><Input value={chg.description} onChange={(e) => setChg({ ...chg, description: e.target.value })} /></Field>
                  <Field label="Amount incl. tax (₹)"><Input type="number" min={0} value={chg.amount} onChange={(e) => setChg({ ...chg, amount: e.target.value })} /></Field>
                  <Button variant="ghost" className="w-full" disabled={!Number(chg.amount)} onClick={() => act.mutate({ path: "add-charge", body: chg })}>Post charge</Button>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
      <Confirm open={!!confirm} danger title={confirm === "cancel" ? "Cancel this reservation?" : "Mark as no-show?"}
        text={confirm === "cancel" ? "The rooms will be released for other guests." : "The rooms will be released."}
        confirmLabel={confirm === "cancel" ? "Cancel reservation" : "Mark no-show"} loading={act.isPending}
        onConfirm={() => act.mutate({ path: confirm === "cancel" ? "cancel" : "no-show", body: { reason: "Cancelled by staff" } })} onClose={() => setConfirm(null)} />
    </>
  );
}
