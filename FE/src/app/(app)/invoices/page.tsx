"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FilePlus2 } from "lucide-react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate, inr } from "@/lib/format";
import CrudPage from "@/components/CrudPage";
import { Button, Drawer, Field, Input, PageHeader, Select, toast } from "@/components/ui";
import type { Reservation } from "../reservations/page";

function Generate({ onDone }: { onDone: () => void }) {
  const { propertyId } = useApp();
  const router = useRouter();
  const qc = useQueryClient();
  const [res, setRes] = useState("");
  const [gst, setGst] = useState("");
  const list = useQuery({
    queryKey: ["inv-res", propertyId],
    queryFn: async () => {
      const [a, b] = await Promise.all(["checked_in", "checked_out"].map((status) => api<Paged<Reservation>>("/reservations/", { params: { property: propertyId, status, page_size: 50, ordering: "-check_out_date" } })));
      return [...a.results, ...b.results];
    },
  });
  const m = useMutation({
    mutationFn: () => api<{ id: number }>("/invoices/generate/", { method: "POST", body: { reservation: Number(res), guest_gstin: gst } }),
    onSuccess: (inv) => { toast.ok("Invoice ready"); qc.invalidateQueries({ queryKey: ["/invoices/"] }); onDone(); router.push(`/invoices/${inv.id}`); },
    onError: (e: Error) => toast.err(e.message),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Reservation" required hint="Checked-in and checked-out stays">
        <Select value={res} onChange={(e) => setRes(e.target.value)}><option value="">Select…</option>
          {list.data?.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.guest_name} · Room {r.rooms.map((x) => x.room_number).join(",")} · {inr(r.total)}</option>)}</Select></Field>
      <Field label="Guest GSTIN (optional)" hint="For corporate / B2B invoices"><Input value={gst} onChange={(e) => setGst(e.target.value.toUpperCase())} maxLength={15} /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" disabled={!res} loading={m.isPending}>Generate invoice</Button></div>
    </form>
  );
}

export default function Invoices() {
  const { user } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader title="Invoices" subtitle="GST invoices with CGST / SGST split — print or save as PDF."
        actions={can(user, "invoices.create") && <Button onClick={() => setOpen(true)}><FilePlus2 className="h-4 w-4" />Generate invoice</Button>} />
      <CrudPage endpoint="/invoices/" perm="invoices" noun="invoice" canAdd={false} canEdit={false} canDelete={false}
        filters={[{ name: "status", label: "All", options: [{ value: "issued", label: "Issued" }, { value: "cancelled", label: "Cancelled" }] }]}
        columns={[{ key: "number", label: "Invoice", render: (r) => <Link href={`/invoices/${r.id}`} className="font-semibold text-emerald hover:underline">{r.number}</Link> },
          { key: "guest_name", label: "Guest" }, { key: "issue_date", label: "Date", render: (r) => fmtDate(r.issue_date, { day: "2-digit", month: "short", year: "numeric" }) },
          { key: "total", label: "Total", right: true, render: (r) => <b>{inr(r.total)}</b> }, { key: "paid", label: "Paid", right: true, render: (r) => inr(r.paid) },
          { key: "status", label: "Status", render: (r) => <span className={r.status === "issued" ? "font-semibold text-emerald" : "text-danger"}>{r.status === "issued" ? "Issued" : "Cancelled"}</span> }]}
        fields={[]}
        rowActions={(r) => <Link href={`/invoices/${r.id}`}><Button size="sm" variant="ghost">View</Button></Link>} />
      <Drawer open={open} onClose={() => setOpen(false)} title="Generate invoice">{open && <Generate onDone={() => setOpen(false)} />}</Drawer>
    </>
  );
}
