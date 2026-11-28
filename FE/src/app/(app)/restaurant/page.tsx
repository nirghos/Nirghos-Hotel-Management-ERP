"use client";
import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Leaf, Minus, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate, inr } from "@/lib/format";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { Button, Card, Drawer, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, toast } from "@/components/ui";
import type { Reservation } from "../reservations/page";

type Menu = { id: number; name: string; price: string; tax_percent: string; is_veg: boolean; is_available: boolean; category: number; category_name: string };
type Table = { id: number; name: string; seats: number };
type Order = { id: number; number: string; kind: string; table_name: string | null; status: string; kitchen_status: string; total: string; subtotal: string; tax_total: string; created_at: string;
  items: { id: number; name: string; quantity: number; price: string }[]; room_numbers: string[]; payment_method: string };

const KIND = { dine_in: "Dine-in", takeaway: "Takeaway", room_service: "Room service" } as Record<string, string>;
const NEXT: Record<string, string> = { new: "preparing", preparing: "ready", ready: "served" };
const NEXT_LABEL: Record<string, string> = { new: "Start cooking", preparing: "Mark ready", ready: "Mark served" };

function InHouseSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { propertyId } = useApp();
  const q = useQuery({ queryKey: ["inhouse", propertyId], queryFn: () => api<Paged<Reservation>>("/reservations/", { params: { property: propertyId, in_house: 1, page_size: 100 } }) });
  return <Select aria-label="In-house guest" value={value} onChange={(e) => onChange(e.target.value)}><option value="">Select in-house guest…</option>
    {q.data?.results.map((r) => <option key={r.id} value={r.id}>Room {r.rooms.map((x) => x.room_number).join(",")} · {r.guest_name}</option>)}</Select>;
}

function POS() {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [cat, setCat] = useState(0);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [kind, setKind] = useState("dine_in");
  const [table, setTable] = useState("");
  const [discount, setDiscount] = useState("");
  const [room, setRoom] = useState("");
  const menu = useQuery({ queryKey: ["pos-menu", propertyId], queryFn: () => api<Paged<Menu>>("/restaurant/menu/", { params: { property: propertyId, page_size: 200 } }) });
  const tables = useQuery({ queryKey: ["pos-tables", propertyId], queryFn: () => api<Paged<Table>>("/restaurant/tables/", { params: { property: propertyId, page_size: 100 } }) });
  const items = menu.data?.results ?? [];
  const cats = useMemo(() => [...new Map(items.map((m) => [m.category, m.category_name])).entries()], [items]);
  const shown = items.filter((m) => (!cat || m.category === cat) && (!search || m.name.toLowerCase().includes(search.toLowerCase())));
  const lines = items.filter((m) => cart[m.id]);
  const sub = lines.reduce((a, m) => a + Number(m.price) * cart[m.id], 0);
  const disc = Math.min(Number(discount || 0), sub);
  const tax = sub ? lines.reduce((a, m) => a + Number(m.price) * cart[m.id] * Number(m.tax_percent) / 100, 0) * (sub - disc) / sub : 0;
  const total = sub - disc + tax;
  const add = (id: number, d: number) => setCart((c) => { const n = (c[id] || 0) + d; const x = { ...c }; if (n <= 0) delete x[id]; else x[id] = Math.min(n, 99); return x; });
  const canOrder = can(user, "restaurant.create");

  const place = useMutation({
    mutationFn: async (after: { pay?: string; room?: string }) => {
      const o = await api<Order>("/restaurant/orders/", { method: "POST", body: { property: propertyId, kind, table: kind === "dine_in" && table ? Number(table) : null, discount: disc || 0,
        items: lines.map((m) => ({ menu_item: m.id, quantity: cart[m.id] })) } });
      if (after.pay) await api(`/restaurant/orders/${o.id}/pay/`, { method: "POST", body: { method: after.pay } });
      if (after.room) await api(`/restaurant/orders/${o.id}/post-to-room/`, { method: "POST", body: { reservation: Number(after.room) } });
      return o;
    },
    onSuccess: (o, v) => { toast.ok(v.pay ? `${o.number} paid` : v.room ? `${o.number} charged to room` : `${o.number} sent to kitchen`); setCart({}); setDiscount(""); setRoom(""); setTable("");
      qc.invalidateQueries({ queryKey: ["orders"] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs"><Search className="absolute left-3.5 top-3 h-4 w-4 text-muted" /><Input className="pl-10" placeholder="Search dishes…" aria-label="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div className="flex flex-wrap gap-2">
            {[[0, "All"] as [number, string], ...cats].map(([id, l]) => (
              <button key={id} onClick={() => setCat(id)} className={clsx("rounded-xl border px-4 py-2 text-sm font-semibold", cat === id ? "border-ink bg-ink text-white" : "border-line bg-white hover:bg-canvas")}>{l}</button>))}
          </div>
        </div>
        {menu.isError && <ErrorState error={menu.error} retry={() => menu.refetch()} />}
        {menu.isLoading && <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>}
        {menu.data && !items.length && <Card><EmptyState title="Menu is empty" text="Add categories and dishes in the Menu tab." /></Card>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {shown.map((m) => (
            <button key={m.id} disabled={!m.is_available || !canOrder} onClick={() => add(m.id, 1)}
              className={clsx("relative rounded-2xl border bg-white p-4 text-left transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50", cart[m.id] ? "border-emerald ring-2 ring-emerald/20" : "border-line hover:border-emerald/50")}>
              <Leaf className={clsx("absolute right-3 top-3 h-4 w-4", m.is_veg ? "text-green" : "text-danger")} aria-label={m.is_veg ? "Veg" : "Non-veg"} />
              <div className="pr-6 text-sm font-bold leading-snug">{m.name}</div><div className="mt-1 text-xs text-muted">{m.category_name}</div>
              <div className="mt-3 font-display text-lg font-extrabold">{inr(m.price)}</div>
              {!m.is_available && <div className="text-xs font-semibold text-danger">Unavailable</div>}
              {cart[m.id] && <span className="absolute bottom-3 right-3 grid h-7 min-w-7 place-items-center rounded-full bg-emerald px-1.5 text-xs font-bold text-white">{cart[m.id]}</span>}
            </button>))}
        </div>
      </div>

      <Card className="h-fit p-5 xl:sticky xl:top-24">
        <h3 className="font-display font-bold">Current order</h3>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Select aria-label="Order type" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          {kind === "dine_in" ? <Select aria-label="Table" value={table} onChange={(e) => setTable(e.target.value)}><option value="">Table…</option>{tables.data?.results.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.seats})</option>)}</Select> : <div />}
        </div>
        <ul className="my-4 max-h-72 divide-y divide-line overflow-y-auto">
          {!lines.length && <li className="py-8 text-center text-sm text-muted">Tap dishes to add them.</li>}
          {lines.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0"><div className="truncate text-sm font-semibold">{m.name}</div><div className="text-xs text-muted">{inr(m.price)} each</div></div>
              <div className="flex items-center gap-1.5">
                <button aria-label={`Remove one ${m.name}`} className="grid h-7 w-7 place-items-center rounded-lg border border-line hover:bg-canvas" onClick={() => add(m.id, -1)}><Minus className="h-3.5 w-3.5" /></button>
                <span className="w-6 text-center text-sm font-bold">{cart[m.id]}</span>
                <button aria-label={`Add one ${m.name}`} className="grid h-7 w-7 place-items-center rounded-lg border border-line hover:bg-canvas" onClick={() => add(m.id, 1)}><Plus className="h-3.5 w-3.5" /></button>
              </div>
              <div className="w-16 text-right text-sm font-semibold">{inr(Number(m.price) * cart[m.id])}</div>
            </li>))}
        </ul>
        <dl className="space-y-1.5 border-t border-line pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{inr(sub)}</dd></div>
          <div className="flex items-center justify-between"><dt className="text-muted">Discount (₹)</dt><dd><Input aria-label="Discount" className="!w-24 !py-1.5 text-right" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} /></dd></div>
          <div className="flex justify-between"><dt className="text-muted">GST</dt><dd>{inr(tax)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2 text-lg font-extrabold"><dt>Total</dt><dd>{inr(total)}</dd></div>
        </dl>
        {canOrder && (
          <div className="mt-4 space-y-2">
            <Button variant="dark" className="w-full" disabled={!lines.length} loading={place.isPending} onClick={() => place.mutate({})}>Send to kitchen (KOT)</Button>
            <div className="grid grid-cols-3 gap-2">{["cash", "upi", "card"].map((m) => <Button key={m} size="sm" disabled={!lines.length} loading={place.isPending} onClick={() => place.mutate({ pay: m })}>Pay {m}</Button>)}</div>
            <div className="flex gap-2 pt-1"><div className="flex-1"><InHouseSelect value={room} onChange={setRoom} /></div>
              <Button size="sm" variant="soft" disabled={!lines.length || !room} loading={place.isPending} onClick={() => place.mutate({ room })}>Charge to room</Button></div>
          </div>)}
      </Card>
    </div>
  );
}

function Orders() {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [pay, setPay] = useState<Order | null>(null);
  const [room, setRoom] = useState("");
  const open = useQuery({ queryKey: ["orders", "open", propertyId], refetchInterval: 8000, queryFn: () => api<Paged<Order>>("/restaurant/orders/", { params: { property: propertyId, status: "open", page_size: 50, ordering: "created_at" } }) });
  const done = useQuery({ queryKey: ["orders", "done", propertyId], queryFn: () => api<Paged<Order>>("/restaurant/orders/", { params: { property: propertyId, page_size: 15 } }) });
  const act = useMutation({
    mutationFn: ({ id, path, body }: { id: number; path: string; body?: object }) => api(`/restaurant/orders/${id}/${path}/`, { method: "POST", body: body || {} }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["orders"] }); setPay(null); setRoom(""); }, onError: (e: Error) => toast.err(e.message),
  });
  const w = can(user, "restaurant.update");
  return (
    <>
      <h3 className="font-display mb-3 font-bold">Live kitchen board <span className="text-sm font-normal text-muted">· refreshes every few seconds</span></h3>
      {open.isError && <ErrorState error={open.error} />}
      {open.isLoading && <Skeleton className="h-40" />}
      {open.data && !open.data.results.length && <Card><EmptyState title="No open orders" text="New orders from the POS appear here for the kitchen." /></Card>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {open.data?.results.map((o) => (
          <Card key={o.id} className={clsx("p-4", o.kitchen_status === "ready" && "border-emerald ring-2 ring-emerald/20")}>
            <div className="flex items-start justify-between"><div><div className="font-display font-bold">{o.number}</div><div className="text-xs text-muted">{KIND[o.kind]}{o.table_name && ` · ${o.table_name}`} · {fmtDate(o.created_at, { hour: "2-digit", minute: "2-digit" })}</div></div>
              <span className={clsx("rounded-full px-2.5 py-1 text-xs font-bold capitalize", o.kitchen_status === "ready" ? "bg-mint text-emerald-dark" : o.kitchen_status === "preparing" ? "bg-gold-soft text-[#9a6a10]" : "bg-info-soft text-info")}>{o.kitchen_status}</span></div>
            <ul className="my-3 space-y-1 text-sm">{o.items.map((i) => <li key={i.id} className="flex justify-between"><span><b>{i.quantity}×</b> {i.name}</span></li>)}</ul>
            <div className="flex items-center justify-between border-t border-line pt-3"><b>{inr(o.total)}</b>
              <div className="flex flex-wrap justify-end gap-1.5">
                {w && NEXT[o.kitchen_status] && <Button size="sm" variant="soft" onClick={() => act.mutate({ id: o.id, path: "kitchen", body: { status: NEXT[o.kitchen_status] } })}>{NEXT_LABEL[o.kitchen_status]}</Button>}
                {w && <Button size="sm" onClick={() => setPay(o)}>Bill</Button>}
                {w && <Button size="sm" variant="ghost" onClick={() => confirm(`Cancel ${o.number}?`) && act.mutate({ id: o.id, path: "cancel" })}>✕</Button>}</div></div>
          </Card>))}
      </div>
      <h3 className="font-display mb-3 mt-8 font-bold">Recent orders</h3>
      <Card className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="bg-canvas text-left text-xs uppercase text-muted"><tr>{["Order", "Type", "When", "Status", "Total"].map((h, i) => <th key={h} className={clsx("px-4 py-3", i === 4 && "text-right")}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{done.data?.results.map((o) => (
          <tr key={o.id}><td className="px-4 py-2.5 font-semibold">{o.number}</td><td className="px-4 py-2.5">{KIND[o.kind]}{o.table_name && ` · ${o.table_name}`}{o.room_numbers.length > 0 && ` · Room ${o.room_numbers.join(",")}`}</td>
            <td className="px-4 py-2.5 text-muted">{fmtDate(o.created_at, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
            <td className="px-4 py-2.5 capitalize">{o.status.replace(/_/g, " ")}{o.payment_method && ` · ${o.payment_method}`}</td><td className="px-4 py-2.5 text-right font-semibold">{inr(o.total)}</td></tr>))}</tbody></table></Card>

      <Drawer open={!!pay} onClose={() => setPay(null)} title={pay ? `Bill ${pay.number}` : ""}>
        {pay && <div className="space-y-5">
          <dl className="space-y-1.5 text-sm"><div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{inr(pay.subtotal)}</dd></div><div className="flex justify-between"><dt className="text-muted">GST</dt><dd>{inr(pay.tax_total)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 text-xl font-extrabold"><dt>Total</dt><dd>{inr(pay.total)}</dd></div></dl>
          <div><div className="mb-2 text-xs font-semibold">Collect payment</div><div className="grid grid-cols-3 gap-2">{["cash", "upi", "card"].map((m) => <Button key={m} loading={act.isPending} onClick={() => act.mutate({ id: pay.id, path: "pay", body: { method: m } })}>{m.toUpperCase()}</Button>)}</div></div>
          <div><Field label="…or charge to an in-house guest's room"><InHouseSelect value={room} onChange={setRoom} /></Field>
            <Button className="mt-2 w-full" variant="soft" disabled={!room} loading={act.isPending} onClick={() => act.mutate({ id: pay.id, path: "post-to-room", body: { reservation: Number(room) } })}>Post to room folio</Button></div>
        </div>}
      </Drawer>
    </>
  );
}

export default function Restaurant() {
  const [tab, setTab] = useState("pos");
  return (
    <>
      <PageHeader title="Restaurant & POS" subtitle="Fast billing, kitchen tickets and room-charge posting." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "pos", label: "POS" }, { key: "orders", label: "Kitchen & orders" }, { key: "menu", label: "Menu" }, { key: "categories", label: "Categories" }, { key: "tables", label: "Tables" }]} />
      {tab === "pos" && <POS />}
      {tab === "orders" && <Orders />}
      {tab === "menu" && (
        <CrudPage endpoint="/restaurant/menu/" perm="restaurant" noun="dish" addLabel="Add dish"
          columns={[{ key: "name", label: "Dish", render: (r) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-muted">{r.category_name}</div></div> },
            { key: "price", label: "Price", right: true, render: (r) => inr(r.price) }, { key: "tax_percent", label: "GST", right: true, render: (r) => `${Number(r.tax_percent)}%` },
            { key: "is_veg", label: "Type", render: (r) => (r.is_veg ? "Veg" : "Non-veg") }, { key: "is_available", label: "Available", render: (r) => (r.is_available ? "Yes" : <span className="text-danger">No</span>) }]}
          fields={[{ name: "name", label: "Dish name", required: true }, { name: "category", label: "Category", type: "select", required: true, source: { endpoint: "/restaurant/categories/" } },
            { name: "price", label: "Price (₹)", type: "number", required: true, half: true }, { name: "tax_percent", label: "GST %", type: "number", required: true, half: true, defaultValue: 5 },
            { name: "description", label: "Description" }, { name: "is_veg", label: "Vegetarian", type: "checkbox", defaultValue: true }, { name: "is_available", label: "Available today", type: "checkbox", defaultValue: true }]} />
      )}
      {tab === "categories" && (
        <CrudPage endpoint="/restaurant/categories/" perm="restaurant" noun="category" addLabel="Add category"
          columns={[{ key: "name", label: "Category" }, { key: "sort", label: "Order" }]}
          fields={[{ name: "name", label: "Category name", required: true }, { name: "sort", label: "Display order", type: "number", step: "1", defaultValue: 0 }]} />
      )}
      {tab === "tables" && (
        <CrudPage endpoint="/restaurant/tables/" perm="restaurant" noun="table" addLabel="Add table"
          columns={[{ key: "name", label: "Table" }, { key: "seats", label: "Seats" }]}
          fields={[{ name: "name", label: "Table name", required: true }, { name: "seats", label: "Seats", type: "number", step: "1", required: true, defaultValue: 4 }]} />
      )}
    </>
  );
}
