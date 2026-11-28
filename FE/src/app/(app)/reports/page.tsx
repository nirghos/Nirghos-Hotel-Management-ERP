"use client";
import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { API_URL, api, tokens } from "@/lib/api";
import { useApp } from "@/lib/store";
import { addDays, fmtDate, inr, iso, todayIso } from "@/lib/format";
import { Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, toast } from "@/components/ui";

const REPORTS = [
  ["bookings", "Bookings", "Every reservation by arrival date"], ["occupancy", "Occupancy · ADR · RevPAR", "Daily performance"], ["revenue", "Collections", "Cash, UPI, card and bank receipts"],
  ["restaurant", "Restaurant sales", "Orders with GST"], ["gst", "GST on rooms", "CGST / SGST per stay"], ["expenses", "Expenses", "All recorded expenses"],
  ["stock", "Stock valuation", "Current stock and low-stock flags"], ["payroll", "Payroll", "Month-end salary sheet"],
];
const MONEY = /total|revenue|adr|revpar|amount|balance|cost|value|subtotal|discount|gst|cgst|sgst|payable|salary|taxable|cash|upi|card|bank/i;
const isIso = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default function Reports() {
  const { propertyId } = useApp();
  const [name, setName] = useState("bookings");
  const [start, setStart] = useState(iso(addDays(new Date(), -29)));
  const [end, setEnd] = useState(todayIso());
  const params = { property: propertyId, start, end, month: end.slice(0, 7) };
  const q = useQuery({ queryKey: ["report", name, propertyId, start, end], queryFn: () => api<{ title: string; columns: string[]; rows: any[][] }>(`/reports/run/${name}/`, { params }) });

  const download = async () => {
    const qs = new URLSearchParams({ property: String(propertyId), start, end, month: end.slice(0, 7), export: "csv" });
    const r = await fetch(`${API_URL}/reports/run/${name}/?${qs}`, { headers: { Authorization: `Bearer ${tokens.access}` } });
    if (!r.ok) return toast.err("Export failed");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = `${name}_${start}_${end}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const cell = (v: any, col: string) => (v === null || v === undefined || v === "" ? "—" : isIso(v) ? fmtDate(v, { day: "2-digit", month: "short", year: "numeric" }) : typeof v === "number" || (/^-?\d+(\.\d+)?$/.test(String(v)) && MONEY.test(col)) ? (MONEY.test(col) ? inr(v) : String(v)) : String(v));
  const numeric = (col: string) => MONEY.test(col);

  return (
    <>
      <PageHeader title="Reports" subtitle="Run a report, print it, or export to Excel (CSV)." />
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <nav className="no-print space-y-1" aria-label="Reports">
          {REPORTS.map(([k, l, d]) => (
            <button key={k} onClick={() => setName(k)} aria-current={name === k} className={clsx("w-full rounded-xl px-4 py-3 text-left transition", name === k ? "bg-navy text-white" : "bg-white text-ink hover:bg-canvas border border-line")}>
              <div className="text-sm font-semibold">{l}</div><div className={clsx("text-xs", name === k ? "text-white/70" : "text-muted")}>{d}</div></button>))}
        </nav>
        <div className="min-w-0">
          <div className="no-print mb-4 flex flex-wrap items-end gap-4">
            <Field label="From"><Input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="To"><Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
            <div className="ml-auto flex gap-2"><Button variant="ghost" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button><Button onClick={download}><Download className="h-4 w-4" />Export CSV</Button></div>
          </div>
          {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
          {q.isLoading && <Skeleton className="h-64" />}
          {q.data && (
            <Card className="overflow-hidden">
              <div className="border-b border-line px-5 py-4"><h2 className="font-display text-lg font-bold">{q.data.title}</h2><p className="text-xs text-muted">{fmtDate(start, { day: "2-digit", month: "short", year: "numeric" })} – {fmtDate(end, { day: "2-digit", month: "short", year: "numeric" })} · {q.data.rows.length} rows</p></div>
              {!q.data.rows.length ? <EmptyState title="No data for this period" /> : (
                <div className="scroll-thin overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted"><tr>{q.data.columns.map((c) => <th key={c} className={clsx("px-4 py-3 font-semibold", numeric(c) && "text-right")}>{c}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">{q.data.rows.map((r, i) => <tr key={i} className="hover:bg-canvas/60">{r.map((v, j) => <td key={j} className={clsx("px-4 py-2.5", numeric(q.data!.columns[j]) && "text-right")}>{cell(v, q.data!.columns[j])}</td>)}</tr>)}</tbody></table></div>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
