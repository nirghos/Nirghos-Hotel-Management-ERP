"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate, inr, iso, todayIso } from "@/lib/format";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { Button, Card, Drawer, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, toast } from "@/components/ui";

type PO = { id: number; number: string; supplier_name: string; status: string; order_date: string; total: string; paid_amount: string; due: string;
  items: { id: number; item_name: string; unit: string; quantity: string; unit_cost: string }[] };
const LABEL: Record<string, string> = { draft: "Pending approval", approved: "Approved", received: "Received", cancelled: "Cancelled" };
const TONE: Record<string, string> = { draft: "bg-gold-soft text-[#9a6a10]", approved: "bg-info-soft text-info", received: "bg-mint text-emerald-dark", cancelled: "bg-canvas text-muted" };

function NewPO({ onDone }: { onDone: () => void }) {
  const { propertyId } = useApp();
  const qc = useQueryClient();
  const sup = useQuery({ queryKey: ["sup"], queryFn: () => api<Paged<{ id: number; name: string }>>("/purchase/suppliers/", { params: { page_size: 200 } }) });
  const items = useQuery({ queryKey: ["inv-all", propertyId], queryFn: () => api<Paged<{ id: number; name: string; unit: string; cost_price: string }>>("/inventory/items/", { params: { page_size: 200, property: propertyId } }) });
  const [f, setF] = useState({ supplier: "", order_date: todayIso(), expected_date: iso(new Date(Date.now() + 3 * 86400000)), notes: "" });
  const [lines, setLines] = useState([{ item: "", quantity: "", unit_cost: "" }]);
  const total = lines.reduce((a, l) => a + Number(l.quantity || 0) * Number(l.unit_cost || 0), 0);
  const ok = f.supplier && lines.length > 0 && lines.every((l) => l.item && Number(l.quantity) > 0 && l.unit_cost !== "");
  const m = useMutation({
    mutationFn: () => api("/purchase/orders/", { method: "POST", body: { property: propertyId, ...f, supplier: Number(f.supplier), items: lines.map((l) => ({ item: Number(l.item), quantity: l.quantity, unit_cost: l.unit_cost })) } }),
    onSuccess: () => { toast.ok("Purchase order created"); qc.invalidateQueries({ queryKey: ["pos"] }); onDone(); }, onError: (e: Error) => toast.err(e.message),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Supplier" required><Select value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })}><option value="">Select supplier…</option>{sup.data?.results.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <div className="grid grid-cols-2 gap-4"><Field label="Order date" required><Input type="date" value={f.order_date} onChange={(e) => setF({ ...f, order_date: e.target.value })} /></Field>
        <Field label="Expected delivery"><Input type="date" value={f.expected_date} onChange={(e) => setF({ ...f, expected_date: e.target.value })} /></Field></div>
      <div className="space-y-2">
        <div className="text-xs font-semibold">Items</div>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_80px_90px_36px] gap-2">
            <Select aria-label="Item" value={l.item} onChange={(e) => { const it = items.data?.results.find((x) => String(x.id) === e.target.value); setLines(lines.map((x, j) => (j === i ? { ...x, item: e.target.value, unit_cost: x.unit_cost || (it ? it.cost_price : "") } : x))); }}>
              <option value="">Item…</option>{items.data?.results.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>)}</Select>
            <Input aria-label="Quantity" type="number" min={0} step="0.001" placeholder="Qty" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
            <Input aria-label="Unit cost" type="number" min={0} step="0.01" placeholder="₹ each" value={l.unit_cost} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit_cost: e.target.value } : x)))} />
            <button type="button" aria-label="Remove line" disabled={lines.length === 1} className="rounded-lg text-muted hover:text-danger disabled:opacity-30" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="mx-auto h-4 w-4" /></button>
          </div>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={() => setLines([...lines, { item: "", quantity: "", unit_cost: "" }])}><Plus className="h-3.5 w-3.5" />Add line</Button>
      </div>
      <div className="flex justify-between border-t border-line pt-3 font-semibold"><span>Order total</span><span>{inr(total)}</span></div>
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" loading={m.isPending} disabled={!ok}>Create order</Button></div>
    </form>
  );
}

function Orders() {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [paying, setPaying] = useState<PO | null>(null);
  const [amt, setAmt] = useState("");
  const q = useQuery({ queryKey: ["pos", propertyId, status], queryFn: () => api<Paged<PO>>("/purchase/orders/", { params: { property: propertyId, status, page_size: 50 } }) });
  const act = useMutation({
    mutationFn: ({ id, path, body }: { id: number; path: string; body?: object }) => api(`/purchase/orders/${id}/${path}/`, { method: "POST", body: body || {} }),
    onSuccess: () => { toast.ok("Done"); setPaying(null); setAmt(""); qc.invalidateQueries({ queryKey: ["pos"] }); qc.invalidateQueries({ queryKey: ["/inventory/items/"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-3">
        <Select aria-label="Status" className="w-48" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        {can(user, "purchase.create") && <Button className="ml-auto" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New purchase order</Button>}
      </div>
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.isLoading && <Skeleton className="h-48" />}
      {q.data && !q.data.results.length && <Card><EmptyState title="No purchase orders" text="Create an order to restock inventory." /></Card>}
      <div className="space-y-3">
        {q.data?.results.map((po) => (
          <Card key={po.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="font-display font-bold">{po.number} <span className={`ml-2 rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[po.status]}`}>{LABEL[po.status]}</span></div>
                <div className="text-sm text-muted">{po.supplier_name} · {fmtDate(po.order_date)}</div></div>
              <div className="text-right"><div className="font-display text-xl font-extrabold">{inr(po.total)}</div>
                {po.status === "received" && <div className={`text-xs ${Number(po.due) > 0 ? "font-semibold text-danger" : "text-emerald"}`}>{Number(po.due) > 0 ? `Due ${inr(po.due)}` : "Paid in full"}</div>}</div>
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{po.items.map((i) => <li key={i.id}>{i.item_name} × {Number(i.quantity)} {i.unit} @ {inr(i.unit_cost)}</li>)}</ul>
            <div className="mt-4 flex flex-wrap gap-2">
              {po.status === "draft" && can(user, "purchase.approve") && <Button size="sm" loading={act.isPending} onClick={() => act.mutate({ id: po.id, path: "approve" })}>Approve</Button>}
              {po.status === "approved" && can(user, "purchase.receive") && <Button size="sm" loading={act.isPending} onClick={() => act.mutate({ id: po.id, path: "receive" })}>Mark received (add to stock)</Button>}
              {po.status === "received" && Number(po.due) > 0 && can(user, "purchase.pay") && <Button size="sm" variant="dark" onClick={() => { setPaying(po); setAmt(po.due); }}>Record payment</Button>}
              {(po.status === "draft" || po.status === "approved") && can(user, "purchase.update") && <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: po.id, path: "cancel" })}>Cancel</Button>}
            </div>
          </Card>
        ))}
      </div>
      <Drawer open={open} onClose={() => setOpen(false)} title="New purchase order" width="max-w-xl">{open && <NewPO onDone={() => setOpen(false)} />}</Drawer>
      <Drawer open={!!paying} onClose={() => setPaying(null)} title={`Pay ${paying?.number}`}>
        {paying && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act.mutate({ id: paying.id, path: "pay", body: { amount: amt, method: "bank" } }); }}>
          <p className="text-sm text-muted">Outstanding: <b className="text-ink">{inr(paying.due)}</b> to {paying.supplier_name}</p>
          <Field label="Amount (₹)" required><Input type="number" step="0.01" max={paying.due} value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
          <p className="text-xs text-muted">This is also recorded as an expense in Finance.</p>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setPaying(null)}>Cancel</Button><Button type="submit" loading={act.isPending}>Record payment</Button></div></form>}
      </Drawer>
    </>
  );
}

export default function Purchase() {
  const [tab, setTab] = useState("orders");
  return (
    <>
      <PageHeader title="Purchase" subtitle="Suppliers and purchase orders with approval." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "orders", label: "Purchase orders" }, { key: "suppliers", label: "Suppliers" }]} />
      {tab === "orders" && <Orders />}
      {tab === "suppliers" && (
        <CrudPage endpoint="/purchase/suppliers/" perm="purchase" scoped={false} noun="supplier" addLabel="Add supplier"
          columns={[{ key: "name", label: "Supplier" }, { key: "contact_person", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "gstin", label: "GSTIN" }]}
          fields={[{ name: "name", label: "Supplier name", required: true }, { name: "contact_person", label: "Contact person", half: true }, { name: "phone", label: "Phone", half: true },
            { name: "email", label: "Email", type: "email" }, { name: "gstin", label: "GSTIN" }, { name: "address", label: "Address", type: "textarea" }]} />
      )}
    </>
  );
}
