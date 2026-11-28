"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Scale, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";
import { fmtDate, inr, iso, todayIso } from "@/lib/format";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { Card, ErrorState, Field, Input, PageHeader, Skeleton, StatCard } from "@/components/ui";

type Sum = { income: number; guest_income: number; restaurant_income: number; expenses: number; profit: number; receivable: number; payable: number;
  expense_by_category: Record<string, number>; gst_collected: { rooms: number; restaurant: number; cgst: number; sgst: number };
  series: { date: string; income: number; expense: number }[] };
const CATS = [["purchase", "Purchases"], ["salary", "Salaries"], ["utilities", "Utilities"], ["maintenance", "Maintenance"], ["marketing", "Marketing"], ["rent", "Rent"], ["tax", "Taxes"], ["other", "Other"]];

function Overview() {
  const { propertyId } = useApp();
  const [start, setStart] = useState(iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [end, setEnd] = useState(todayIso());
  const q = useQuery({ queryKey: ["fin", propertyId, start, end], queryFn: () => api<Sum>("/finance/summary/", { params: { property: propertyId, start, end } }) });
  const d = q.data;
  return (
    <>
      <div className="mb-5 flex flex-wrap gap-4">
        <Field label="From"><Input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={end} min={start} max={todayIso()} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.isLoading && <Skeleton className="h-64" />}
      {d && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Income" value={inr(d.income)} tone="emerald" icon={<ArrowUpRight className="h-5 w-5" />} hint={`Rooms ${inr(d.guest_income)} · Restaurant ${inr(d.restaurant_income)}`} />
            <StatCard label="Expenses" value={inr(d.expenses)} tone="danger" icon={<ArrowDownRight className="h-5 w-5" />} />
            <StatCard label="Profit" value={inr(d.profit)} tone={d.profit >= 0 ? "navy" : "danger"} icon={<Scale className="h-5 w-5" />} hint="Income − expenses (cash basis)" />
            <StatCard label="Receivable / Payable" value={`${inr(d.receivable)} / ${inr(d.payable)}`} tone="gold" icon={<Wallet className="h-5 w-5" />} hint="Guest dues · supplier dues" />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <h3 className="font-display font-bold">Income vs expenses</h3>
              <div className="mt-4 h-64"><ResponsiveContainer><BarChart data={d.series.map((s) => ({ ...s, income: Number(s.income), expense: Number(s.expense), label: fmtDate(s.date) }))}>
                <CartesianGrid stroke="#e7ecef" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11, fill: "#718096" }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#718096" }} tickLine={false} axisLine={false} width={55} /><Tooltip formatter={(v) => inr(Number(v))} /><Legend />
                <Bar dataKey="income" name="Income" fill="#15966A" radius={[4, 4, 0, 0]} /><Bar dataKey="expense" name="Expenses" fill="#D9A441" radius={[4, 4, 0, 0]} />
              </BarChart></ResponsiveContainer></div>
            </Card>
            <div className="space-y-4">
              <Card className="p-5"><h3 className="font-display font-bold">GST collected</h3>
                <dl className="mt-3 space-y-1.5 text-sm"><div className="flex justify-between"><dt className="text-muted">Rooms</dt><dd>{inr(d.gst_collected.rooms)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Restaurant</dt><dd>{inr(d.gst_collected.restaurant)}</dd></div>
                  <div className="flex justify-between border-t border-line pt-1.5"><dt className="text-muted">CGST</dt><dd>{inr(d.gst_collected.cgst)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">SGST</dt><dd>{inr(d.gst_collected.sgst)}</dd></div></dl></Card>
              <Card className="p-5"><h3 className="font-display font-bold">Expenses by category</h3>
                {Object.keys(d.expense_by_category).length === 0 ? <p className="py-4 text-sm text-muted">No expenses in this period.</p> : (
                  <ul className="mt-3 space-y-2 text-sm">{Object.entries(d.expense_by_category).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                    <li key={k} className="flex justify-between"><span className="capitalize text-muted">{k}</span><b>{inr(v)}</b></li>))}</ul>)}</Card>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function Finance() {
  const [tab, setTab] = useState("overview");
  return (
    <>
      <PageHeader title="Finance" subtitle="Income, expenses, profit and GST at a glance." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "overview", label: "Overview" }, { key: "expenses", label: "Expenses" }]} />
      {tab === "overview" && <Overview />}
      {tab === "expenses" && (
        <CrudPage endpoint="/finance/expenses/" perm="finance" noun="expense" addLabel="Add expense"
          filters={[{ name: "category", label: "All categories", options: CATS.map(([value, label]) => ({ value, label })) }]}
          columns={[{ key: "date", label: "Date", render: (r) => fmtDate(r.date, { day: "2-digit", month: "short", year: "numeric" }) },
            { key: "category", label: "Category", render: (r) => <span className="capitalize">{r.category}</span> }, { key: "description", label: "Description" },
            { key: "method", label: "Paid via", render: (r) => <span className="capitalize">{r.method}</span> }, { key: "amount", label: "Amount", right: true, render: (r) => <b>{inr(r.amount)}</b> }]}
          fields={[{ name: "date", label: "Date", type: "date", required: true, defaultValue: todayIso(), half: true }, { name: "amount", label: "Amount (₹)", type: "number", required: true, half: true },
            { name: "category", label: "Category", type: "select", required: true, defaultValue: "other", half: true, options: CATS.map(([value, label]) => ({ value, label })) },
            { name: "method", label: "Paid via", type: "select", required: true, defaultValue: "cash", half: true, options: ["cash", "upi", "card", "bank"].map((v) => ({ value: v, label: v })) },
            { name: "description", label: "Description", required: true }, { name: "reference", label: "Reference / bill no." }]} />
      )}
    </>
  );
}
