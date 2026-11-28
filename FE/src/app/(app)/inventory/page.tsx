"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownUp, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate, inr, num } from "@/lib/format";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { Button, Drawer, Field, Input, PageHeader, Select, StatCard, toast } from "@/components/ui";

type Item = { id: number; name: string; unit: string; quantity: string; min_stock: string; cost_price: string };

function MoveForm({ item, onDone }: { item: Item; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ kind: "out", quantity: "", unit_cost: "", reason: "" });
  const m = useMutation({
    mutationFn: () => api("/inventory/moves/", { method: "POST", body: { item: item.id, kind: f.kind, quantity: f.quantity, unit_cost: f.unit_cost || 0, reason: f.reason } }),
    onSuccess: () => { toast.ok("Stock updated"); qc.invalidateQueries({ queryKey: ["/inventory/items/"] }); qc.invalidateQueries({ queryKey: ["/inventory/moves/"] }); onDone(); },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <p className="text-sm text-muted">Current stock: <b className="text-ink">{num(item.quantity)} {item.unit}</b></p>
      <Field label="Type"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
        <option value="in">Stock in (received)</option><option value="out">Stock out (used / issued)</option><option value="adjust">Adjustment (set counted quantity)</option></Select></Field>
      <Field label={f.kind === "adjust" ? "Counted quantity" : "Quantity"} required><Input type="number" step="0.001" min={0} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} required /></Field>
      {f.kind === "in" && <Field label="Cost per unit (₹)"><Input type="number" step="0.01" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} /></Field>}
      <Field label="Reason / note"><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" loading={m.isPending} disabled={!f.quantity}>Update stock</Button></div>
    </form>
  );
}

export default function Inventory() {
  const { user, propertyId } = useApp();
  const [tab, setTab] = useState("items");
  const [move, setMove] = useState<Item | null>(null);
  const low = useQuery({ queryKey: ["/inventory/items/", "low", propertyId], queryFn: () => api<Paged<Item>>("/inventory/items/", { params: { low: 1, property: propertyId } }) });
  return (
    <>
      <PageHeader title="Inventory" subtitle="Stock levels, movements and low-stock alerts." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Low-stock items" value={low.data?.count ?? "–"} tone={low.data?.count ? "danger" : "emerald"} icon={<TriangleAlert className="h-5 w-5" />} hint={low.data?.results.slice(0, 3).map((i) => i.name).join(", ") || "All items are above minimum"} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "items", label: "Items & stock" }, { key: "moves", label: "Stock movements" }]} />
      {tab === "items" && (
        <CrudPage endpoint="/inventory/items/" perm="inventory" noun="item" addLabel="Add item"
          filters={[{ name: "low", label: "All stock levels", options: [{ value: "1", label: "Low stock only" }] }]}
          columns={[
            { key: "name", label: "Item", render: (r) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-muted">{r.category}</div></div> },
            { key: "quantity", label: "In stock", render: (r) => <span className={Number(r.quantity) <= Number(r.min_stock) ? "font-bold text-danger" : "font-semibold"}>{num(r.quantity)} {r.unit}{Number(r.quantity) <= Number(r.min_stock) && " ⚠ low"}</span> },
            { key: "min_stock", label: "Minimum", render: (r) => `${num(r.min_stock)} ${r.unit}` },
            { key: "cost_price", label: "Cost", right: true, render: (r) => inr(r.cost_price) },
            { key: "value", label: "Value", right: true, render: (r) => inr(Number(r.quantity) * Number(r.cost_price)) },
          ]}
          fields={[{ name: "name", label: "Item name", required: true }, { name: "category", label: "Category", half: true, hint: "Food, Linen, Housekeeping…" }, { name: "unit", label: "Unit", half: true, defaultValue: "pcs", required: true },
            { name: "min_stock", label: "Minimum stock (alert level)", type: "number", step: "0.001", defaultValue: 0, half: true }, { name: "cost_price", label: "Cost price (₹)", type: "number", defaultValue: 0, half: true }]}
          rowActions={(r) => can(user, "inventory.update") && <Button size="sm" variant="soft" onClick={() => setMove(r as Item)}><ArrowDownUp className="h-3.5 w-3.5" />Stock</Button>} />
      )}
      {tab === "moves" && (
        <CrudPage endpoint="/inventory/moves/" perm="inventory" noun="movement" canAdd={false} canEdit={false} canDelete={false}
          filters={[{ name: "kind", label: "All types", options: [{ value: "in", label: "Stock in" }, { value: "out", label: "Stock out" }, { value: "adjust", label: "Adjustments" }] }]}
          columns={[
            { key: "created_at", label: "When", render: (r) => fmtDate(r.created_at, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) },
            { key: "item_name", label: "Item" },
            { key: "kind", label: "Type", render: (r) => ({ in: "Stock in", out: "Stock out", adjust: "Adjustment" } as Record<string, string>)[r.kind] },
            { key: "quantity", label: "Change", render: (r) => <b className={Number(r.quantity) >= 0 ? "text-emerald" : "text-danger"}>{Number(r.quantity) > 0 ? "+" : ""}{num(r.quantity)}</b> },
            { key: "balance_after", label: "Balance", render: (r) => num(r.balance_after) }, { key: "reason", label: "Note" },
          ]} fields={[]} scoped />
      )}
      <Drawer open={!!move} onClose={() => setMove(null)} title={move ? `Stock — ${move.name}` : ""}>{move && <MoveForm item={move} onDone={() => setMove(null)} />}</Drawer>
    </>
  );
}
