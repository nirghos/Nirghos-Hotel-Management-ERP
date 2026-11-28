"use client";
import clsx from "clsx";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { api, Paged } from "@/lib/api";
import { useApp } from "@/lib/store";
import { addDays, inr, iso, SOURCES } from "@/lib/format";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, Skeleton, Textarea, toast } from "@/components/ui";

type Avail = { nights: number; rooms: { id: number; number: string; floor: string; room_type: string; rate: string; total: string }[] };
type Guest = { id: number; name: string; phone: string };

function Wizard() {
  const router = useRouter();
  const sp = useSearchParams();
  const { propertyId } = useApp();
  const [ci, setCi] = useState(sp.get("in") || iso(new Date()));
  const [co, setCo] = useState(() => iso(addDays(new Date(sp.get("in") || new Date()), 1)));
  const [picked, setPicked] = useState<number[]>(sp.get("room") ? [Number(sp.get("room"))] : []);
  const [guestId, setGuestId] = useState<number | null>(null);
  const [gSearch, setGSearch] = useState("");
  const [newGuest, setNewGuest] = useState({ name: "", phone: "" });
  const [form, setForm] = useState({ adults: 2, children: 0, source: "walk_in", discount: 0, advance: 0, method: "cash", notes: "", coupon: "" });
  const valid = co > ci;

  const avail = useQuery({
    queryKey: ["availability", propertyId, ci, co], enabled: valid && !!propertyId,
    queryFn: () => api<Avail>("/reservations/availability/", { params: { property: propertyId, check_in: ci, check_out: co } }),
  });
  const guests = useQuery({
    queryKey: ["guest-search", gSearch], enabled: gSearch.length >= 2,
    queryFn: () => api<Paged<Guest>>("/guests/", { params: { search: gSearch, page_size: 6 } }),
  });
  useEffect(() => { if (avail.data) setPicked((p) => p.filter((id) => avail.data!.rooms.some((r) => r.id === id))); }, [avail.data]);

  const chosen = avail.data?.rooms.filter((r) => picked.includes(r.id)) ?? [];
  const roomTotal = useMemo(() => chosen.reduce((a, r) => a + Number(r.total), 0), [chosen]);

  const create = useMutation({
    mutationFn: () => api<{ id: number; code: string }>("/reservations/", { method: "POST", body: {
      property: propertyId, check_in_date: ci, check_out_date: co, adults: form.adults, children: form.children, source: form.source,
      discount: form.discount || 0, notes: form.notes, rooms: picked.map((room) => ({ room })),
      guest: guestId, new_guest: guestId ? undefined : newGuest,
      coupon: form.coupon.trim(), advance_amount: form.advance || 0, advance_method: form.method } }),
    onSuccess: (r) => { toast.ok(`Reservation ${r.code} confirmed`); router.push(`/reservations/${r.id}`); },
    onError: (e: Error) => toast.err(e.message),
  });

  const canSubmit = valid && picked.length > 0 && (guestId || newGuest.name.trim().length > 1);
  const byType = (avail.data?.rooms ?? []).reduce<Record<string, Avail["rooms"]>>((a, r) => ((a[r.room_type] ||= []).push(r), a), {});

  return (
    <>
      <PageHeader title="New reservation" subtitle="Pick dates, choose rooms, add the guest. Taxes are calculated by the server." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="font-display mb-4 font-bold">1 · Dates & guests</h3>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Check-in" required><Input type="date" min={iso(new Date())} value={ci} onChange={(e) => { setCi(e.target.value); if (co <= e.target.value) setCo(iso(addDays(new Date(e.target.value), 1))); }} /></Field>
              <Field label="Check-out" required error={valid ? undefined : "Must be after check-in"}><Input type="date" min={ci} value={co} onChange={(e) => setCo(e.target.value)} /></Field>
              <Field label="Adults"><Input type="number" min={1} value={form.adults} onChange={(e) => setForm({ ...form, adults: Number(e.target.value) })} /></Field>
              <Field label="Children"><Input type="number" min={0} value={form.children} onChange={(e) => setForm({ ...form, children: Number(e.target.value) })} /></Field>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-display mb-4 font-bold">2 · Choose rooms {avail.data && <span className="text-sm font-normal text-muted">· {avail.data.rooms.length} available for {avail.data.nights} night(s)</span>}</h3>
            {avail.isLoading && <Skeleton className="h-32" />}
            {avail.data?.rooms.length === 0 && <EmptyState title="No rooms available" text="Try different dates." />}
            {Object.entries(byType).map(([t, rs]) => (
              <div key={t} className="mb-4">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{t} · {inr(rs[0].rate)}/night</div>
                <div className="flex flex-wrap gap-2">
                  {rs.map((r) => {
                    const on = picked.includes(r.id);
                    return (
                      <button key={r.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])}
                        className={clsx("rounded-xl border px-4 py-2.5 text-left transition", on ? "border-emerald bg-mint" : "border-line bg-white hover:bg-canvas")}>
                        <div className="font-display text-lg font-extrabold">{r.number}</div><div className="text-[11px] text-muted">{on ? "✓ Selected" : `Floor ${r.floor || "-"}`}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>

          <Card className="p-5">
            <h3 className="font-display mb-4 font-bold">3 · Guest</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Field label="Find existing guest" hint="Type at least 2 letters of name or phone">
                  <Input value={gSearch} onChange={(e) => { setGSearch(e.target.value); setGuestId(null); }} placeholder="Search guests…" />
                </Field>
                <div className="mt-2 space-y-1">
                  {guests.data?.results.map((g) => (
                    <button key={g.id} type="button" onClick={() => { setGuestId(g.id); setGSearch(g.name); }}
                      className={clsx("flex w-full justify-between rounded-lg border px-3 py-2 text-left text-sm", guestId === g.id ? "border-emerald bg-mint" : "border-line hover:bg-canvas")}>
                      <b>{g.name}</b><span className="text-muted">{g.phone}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className={clsx("space-y-3", guestId && "pointer-events-none opacity-40")}>
                <Field label="…or new guest name" required={!guestId}><Input value={newGuest.name} onChange={(e) => setNewGuest({ ...newGuest, name: e.target.value })} /></Field>
                <Field label="Mobile number"><Input value={newGuest.phone} onChange={(e) => setNewGuest({ ...newGuest, phone: e.target.value })} /></Field>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-display mb-4 font-bold">4 · Payment & notes</h3>
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <Field label="Source"><Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Coupon code" hint="Checked when you confirm"><Input value={form.coupon} onChange={(e) => setForm({ ...form, coupon: e.target.value.toUpperCase() })} /></Field>
              <Field label="Discount (₹)"><Input type="number" min={0} value={form.discount} onChange={(e) => setForm({ ...form, discount: Number(e.target.value) })} /></Field>
              <Field label="Advance (₹)"><Input type="number" min={0} value={form.advance} onChange={(e) => setForm({ ...form, advance: Number(e.target.value) })} /></Field>
              <Field label="Method"><Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{["cash", "upi", "card", "bank"].map((m) => <option key={m}>{m}</option>)}</Select></Field>
            </div>
            <div className="mt-4"><Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field></div>
          </Card>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <h3 className="font-display font-bold">Summary</h3>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Stay</dt><dd>{avail.data?.nights ?? 0} night(s)</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Rooms</dt><dd>{chosen.map((r) => r.number).join(", ") || "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Room total</dt><dd>{inr(roomTotal)}</dd></div>
              {form.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd>− {inr(form.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">GST</dt><dd className="text-muted">added on confirm</dd></div>
              {form.advance > 0 && <div className="flex justify-between"><dt className="text-muted">Advance</dt><dd>{inr(form.advance)}</dd></div>}
            </dl>
            <Button className="mt-5 w-full" disabled={!canSubmit} loading={create.isPending} onClick={() => create.mutate()}>Confirm reservation</Button>
            {!canSubmit && <p className="mt-2 text-xs text-muted">Select rooms and a guest to continue.</p>}
          </Card>
        </aside>
      </div>
    </>
  );
}

export default function NewReservation() {
  return <Suspense fallback={<Skeleton className="h-96" />}><Wizard /></Suspense>;
}
