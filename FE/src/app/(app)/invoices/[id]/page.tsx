"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { fmtDate, inr } from "@/lib/format";
import { Button, ErrorState, Skeleton, toast } from "@/components/ui";

type Inv = { id: number; number: string; property: number; guest_name: string; guest_gstin: string; guest_address: string; issue_date: string; status: string;
  lines: { description: string; quantity: number; rate: string; amount: string; tax_percent: string }[];
  subtotal: string; discount: string; cgst: string; sgst: string; total: string; paid: number | string; reservation_name: string };

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["invoice", id], queryFn: () => api<Inv>(`/invoices/${id}/`) });
  const prop = useQuery({ queryKey: ["property", q.data?.property], enabled: !!q.data, queryFn: () => api<Record<string, string>>(`/properties/${q.data!.property}/`) });
  const cancel = useMutation({
    mutationFn: () => api(`/invoices/${id}/cancel/`, { method: "POST" }),
    onSuccess: () => { toast.ok("Invoice cancelled"); qc.invalidateQueries({ queryKey: ["invoice", id] }); }, onError: (e: Error) => toast.err(e.message),
  });
  if (q.isLoading) return <Skeleton className="h-96" />;
  if (q.isError || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const i = q.data, p = prop.data || {};
  const due = Number(i.total) - Number(i.paid);
  return (
    <>
      <div className="no-print mb-5 flex justify-end gap-2">
        {i.status === "issued" && can(user, "invoices.update") && <Button variant="ghost" loading={cancel.isPending} onClick={() => confirm("Cancel this invoice?") && cancel.mutate()}>Cancel invoice</Button>}
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" />Print / Save PDF</Button>
      </div>
      <article className="invoice mx-auto max-w-3xl rounded-2xl border border-line bg-white p-8 shadow-sm">
        <header className="flex items-start justify-between border-b border-line pb-5">
          <div><h1 className="font-display text-2xl font-extrabold text-navy">{p.name || "Hotel"}</h1>
            <p className="mt-1 max-w-xs text-sm text-muted">{p.address}{p.city && `, ${p.city}`}{p.state && `, ${p.state}`}<br />{p.phone}{p.email && ` · ${p.email}`}</p>
            {p.gst_number && <p className="mt-1 text-sm"><b>GSTIN:</b> {p.gst_number}</p>}</div>
          <div className="text-right"><div className="font-display text-xl font-bold">TAX INVOICE</div><div className="mt-1 text-sm">{i.number}</div>
            <div className="text-sm text-muted">{fmtDate(i.issue_date, { day: "2-digit", month: "short", year: "numeric" })}</div>
            {i.status === "cancelled" && <div className="mt-1 inline-block rounded bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger">CANCELLED</div>}</div>
        </header>
        <section className="py-5 text-sm"><div className="text-xs font-bold uppercase text-muted">Billed to</div>
          <div className="mt-1 font-semibold">{i.guest_name}</div>{i.guest_address && <div className="text-muted">{i.guest_address}</div>}{i.guest_gstin && <div>GSTIN: {i.guest_gstin}</div>}
          <div className="mt-1 text-muted">Reservation {i.reservation_name}</div></section>
        <table className="w-full text-sm">
          <thead><tr className="border-y border-line bg-canvas text-left text-xs uppercase text-muted"><th className="px-3 py-2">Description</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">GST</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
          <tbody className="divide-y divide-line">{i.lines.map((l, k) => (
            <tr key={k}><td className="px-3 py-2.5">{l.description}</td><td className="px-3 py-2.5 text-right">{l.quantity}</td><td className="px-3 py-2.5 text-right">{inr(l.rate)}</td>
              <td className="px-3 py-2.5 text-right text-muted">{Number(l.tax_percent) ? `${Number(l.tax_percent)}%` : "incl."}</td><td className="px-3 py-2.5 text-right">{inr(l.amount)}</td></tr>))}</tbody>
        </table>
        <dl className="ml-auto mt-5 w-64 space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{inr(i.subtotal)}</dd></div>
          {Number(i.discount) > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd>− {inr(i.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted">CGST</dt><dd>{inr(i.cgst)}</dd></div><div className="flex justify-between"><dt className="text-muted">SGST</dt><dd>{inr(i.sgst)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-extrabold"><dt>Total</dt><dd>{inr(i.total)}</dd></div>
          <div className="flex justify-between text-emerald"><dt>Paid</dt><dd>{inr(i.paid)}</dd></div>
          <div className={`flex justify-between font-bold ${due > 0 ? "text-danger" : ""}`}><dt>Balance due</dt><dd>{inr(due)}</dd></div>
        </dl>
        <footer className="mt-10 border-t border-line pt-4 text-center text-xs text-muted">Thank you for staying with us. This is a computer-generated invoice.</footer>
      </article>
    </>
  );
}
