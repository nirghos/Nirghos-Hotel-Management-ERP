"use client";
import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus, Search, LayoutGrid } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate, inr } from "@/lib/format";
import { Button, Card, Confirm, Drawer, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, StatCard, statusDot, toast } from "@/components/ui";

type Room = {
  id: number; number: string; floor: string; status: string; status_note: string; room_type: number; room_type_name: string; base_rate: string;
  occupancy: null | { guest: string; check_in: string; check_out: string; guests: number; reservation: number };
};
type RType = { id: number; name: string; base_rate: string; max_adults: number; room_count: number };

const roomSchema = z.object({
  number: z.string().min(1, "Room number is required"), floor: z.string().optional(), room_type: z.coerce.number().min(1, "Choose a type"),
});
const typeSchema = z.object({
  name: z.string().min(2, "Name is required"), base_rate: z.coerce.number().positive("Rate must be greater than 0"), max_adults: z.coerce.number().min(1),
});

function RoomForm({ types, onDone, propertyId }: { types: RType[]; onDone: () => void; propertyId: number }) {
  const qc = useQueryClient();
  const f = useForm({ resolver: zodResolver(roomSchema) });
  const m = useMutation({
    mutationFn: (v: z.infer<typeof roomSchema>) => api("/rooms/", { method: "POST", body: { ...v, property: propertyId } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["rooms"] }); toast.ok("Room added"); onDone(); },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <form onSubmit={f.handleSubmit((v) => m.mutate(v as z.infer<typeof roomSchema>))} className="space-y-4">
      <Field label="Room number" required error={f.formState.errors.number?.message as string}><Input {...f.register("number")} /></Field>
      <Field label="Floor"><Input {...f.register("floor")} /></Field>
      <Field label="Room type" required error={f.formState.errors.room_type?.message as string}>
        <Select {...f.register("room_type")} defaultValue=""><option value="" disabled>Select…</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name} — {inr(t.base_rate)}</option>)}</Select>
      </Field>
      <div className="flex justify-end gap-2"><Button variant="ghost" type="button" onClick={onDone}>Cancel</Button><Button type="submit" loading={m.isPending}>Save room</Button></div>
    </form>
  );
}

function TypeForm({ onDone, propertyId }: { onDone: () => void; propertyId: number }) {
  const qc = useQueryClient();
  const f = useForm({ resolver: zodResolver(typeSchema), defaultValues: { max_adults: 2 } });
  const m = useMutation({
    mutationFn: (v: z.infer<typeof typeSchema>) => api("/room-types/", { method: "POST", body: { ...v, property: propertyId } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["room-types"] }); toast.ok("Room type added"); onDone(); },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <form onSubmit={f.handleSubmit((v) => m.mutate(v as z.infer<typeof typeSchema>))} className="space-y-4">
      <Field label="Type name" required error={f.formState.errors.name?.message as string}><Input placeholder="e.g. Deluxe King" {...f.register("name")} /></Field>
      <Field label="Base rate per night (₹)" required error={f.formState.errors.base_rate?.message as string}><Input type="number" step="0.01" {...f.register("base_rate")} /></Field>
      <Field label="Max adults"><Input type="number" {...f.register("max_adults")} /></Field>
      <div className="flex justify-end gap-2"><Button variant="ghost" type="button" onClick={onDone}>Cancel</Button><Button type="submit" loading={m.isPending}>Save type</Button></div>
    </form>
  );
}

export default function Rooms() {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [drawer, setDrawer] = useState<null | "room" | "type">(null);
  const [del, setDel] = useState<Room | null>(null);

  const rooms = useQuery({ queryKey: ["rooms", propertyId], queryFn: () => api<Paged<Room>>("/rooms/", { params: { property: propertyId, page_size: 200 } }) });
  const types = useQuery({ queryKey: ["room-types", propertyId], queryFn: () => api<Paged<RType>>("/room-types/", { params: { property: propertyId, page_size: 100 } }) });
  const remove = useMutation({
    mutationFn: (id: number) => api(`/rooms/${id}/`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["rooms"] }); toast.ok("Room removed"); setDel(null); },
    onError: (e: Error) => { toast.err(e.message); setDel(null); },
  });

  const list = rooms.data?.results ?? [];
  const view = (r: Room) => (r.occupancy ? "occupied" : r.status === "available" ? "ready" : r.status);
  const count = (k: string) => list.filter((r) => k === "all" || view(r) === k).length;
  const shown = list.filter((r) => (filter === "all" || view(r) === filter) &&
    (!search || r.number.includes(search) || r.occupancy?.guest.toLowerCase().includes(search.toLowerCase())));
  const canWrite = can(user, "rooms.create");

  const filters = [["all", "All rooms"], ["ready", "Ready"], ["occupied", "Occupied"], ["dirty", "Dirty"], ["maintenance", "Maintenance"]];

  return (
    <>
      <PageHeader title="Room Command Center" subtitle="Manage status, occupancy, and guests at a glance."
        actions={canWrite && <><Button variant="ghost" onClick={() => setDrawer("type")}>Add room type</Button><Button onClick={() => setDrawer("room")}><Plus className="h-4 w-4" />Add room</Button></>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total rooms" value={list.length} tone="navy" />
        <StatCard label="Occupied" value={count("occupied")} tone="info" />
        <StatCard label="Ready" value={count("ready")} tone="emerald" />
        <StatCard label="Needs attention" value={count("dirty") + count("maintenance")} tone="gold" />
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted" />
          <Input className="pl-10" placeholder="Search by room number or guest…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search rooms" />
        </div>
        <div className="flex flex-wrap gap-2" role="tablist">
          {filters.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
              className={clsx("inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition",
                filter === k ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-canvas")}>
              {k === "all" ? <LayoutGrid className="h-4 w-4" /> : <i className={clsx("h-2 w-2 rounded-full", k === "ready" ? "bg-green" : k === "occupied" ? "bg-info" : k === "dirty" ? "bg-gold" : "bg-muted")} />}
              {label}<span className="text-xs opacity-60">{count(k)}</span>
            </button>
          ))}
        </div>
      </div>

      {rooms.isError && <ErrorState error={rooms.error} retry={() => rooms.refetch()} />}
      {rooms.isLoading && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-44" />)}</div>}
      {rooms.data && shown.length === 0 && <Card><EmptyState title={list.length ? "No rooms match" : "No rooms yet"} text={list.length ? "Try another filter or search." : "Create a room type, then add your first room."} /></Card>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map((r) => {
          const v = view(r);
          const tone = v === "occupied" ? "border-info/25 bg-[#f3f5fc]" : v === "ready" ? "bg-white" : "bg-white";
          return (
            <Card key={r.id} className={clsx("flex min-h-[176px] flex-col p-5", tone, (v === "maintenance" || v === "out_of_order") && "opacity-70")}>
              <div className="flex items-start justify-between">
                <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-muted">{r.room_type_name}</span>
                <div className="flex items-center gap-2">
                  <span className="sr-only">{v}</span>
                  <i title={v} className={clsx("h-3 w-3 rounded-full", v === "occupied" ? "bg-info" : v === "ready" ? "bg-green" : statusDot(r.status))} />
                  {canWrite && <button aria-label={`Delete room ${r.number}`} className="rounded p-0.5 text-muted hover:text-danger" onClick={() => setDel(r)}><MoreHorizontal className="h-4 w-4" /></button>}
                </div>
              </div>
              <div className="font-display mt-2 text-4xl font-extrabold">{r.number}</div>
              <div className="mt-auto pt-4">
                {r.occupancy ? (
                  <div className="flex items-end justify-between">
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-navy text-sm font-bold text-white">{r.occupancy.guest[0]}</div>
                    <div className="text-right"><div className="text-sm font-bold">{r.occupancy.guest}</div><div className="text-xs text-muted">{fmtDate(r.occupancy.check_in)} – {fmtDate(r.occupancy.check_out)}</div></div>
                  </div>
                ) : r.status === "available" ? (
                  <div className="rounded-xl border border-dashed border-line py-3 text-center text-sm text-muted">Ready for check-in · {inr(r.base_rate)}</div>
                ) : r.status === "dirty" || r.status === "cleaning" ? (
                  <div className="rounded-xl bg-gold-soft px-3 py-2.5"><div className="text-sm font-bold text-[#8a5d0c]">Housekeeping</div><div className="text-xs text-[#a87a1f]">{r.status === "dirty" ? "Waiting to be cleaned" : "Cleaning in progress"}</div></div>
                ) : (
                  <div className="rounded-xl bg-canvas px-3 py-2.5"><div className="text-sm font-bold text-muted">{r.status === "maintenance" ? "Maintenance" : r.status === "out_of_order" ? "Out of order" : "Inspected"}</div><div className="text-xs text-muted">{r.status_note || "—"}</div></div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Drawer open={drawer === "room"} onClose={() => setDrawer(null)} title="Add room">
        {propertyId && <RoomForm types={types.data?.results ?? []} propertyId={propertyId} onDone={() => setDrawer(null)} />}
      </Drawer>
      <Drawer open={drawer === "type"} onClose={() => setDrawer(null)} title="Add room type">
        {propertyId && <TypeForm propertyId={propertyId} onDone={() => setDrawer(null)} />}
      </Drawer>
      <Confirm open={!!del} danger title={`Delete room ${del?.number}?`} text="The room will be removed from inventory. Rooms with active reservations cannot be deleted."
        confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </>
  );
}
