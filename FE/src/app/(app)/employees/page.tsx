"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { inr, todayIso } from "@/lib/format";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, StatCard, toast } from "@/components/ui";

type Emp = { id: number; name: string; designation: string; department: string };
const ST = [["present", "Present"], ["half_day", "Half day"], ["leave", "Paid leave"], ["absent", "Absent"]];

function Attendance() {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayIso());
  const [marks, setMarks] = useState<Record<number, string>>({});
  const emps = useQuery({ queryKey: ["emps", propertyId], queryFn: () => api<Paged<Emp>>("/hr/employees/", { params: { property: propertyId, is_active: true, page_size: 200 } }) });
  const att = useQuery({ queryKey: ["att", propertyId, date], queryFn: () => api<Paged<{ employee: number; status: string }>>("/hr/attendance/", { params: { date, property: propertyId, page_size: 200 } }) });
  useEffect(() => { if (att.data) setMarks(Object.fromEntries(att.data.results.map((a) => [a.employee, a.status]))); }, [att.data]);
  const save = useMutation({
    mutationFn: () => api("/hr/attendance/mark/", { method: "POST", body: { date, entries: Object.entries(marks).map(([employee, status]) => ({ employee: Number(employee), status })) } }),
    onSuccess: () => { toast.ok("Attendance saved"); qc.invalidateQueries({ queryKey: ["att"] }); qc.invalidateQueries({ queryKey: ["payroll"] }); }, onError: (e: Error) => toast.err(e.message),
  });
  const canMark = can(user, "hr.update");
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <Field label="Date"><Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} /></Field>
        {canMark && <>
          <Button variant="soft" onClick={() => setMarks(Object.fromEntries((emps.data?.results ?? []).map((e) => [e.id, "present"])))}>Mark all present</Button>
          <Button className="ml-auto" loading={save.isPending} disabled={!Object.keys(marks).length} onClick={() => save.mutate()}>Save attendance</Button></>}
      </div>
      {emps.isError && <ErrorState error={emps.error} />}
      {emps.isLoading ? <Skeleton className="h-48" /> : !emps.data?.results.length ? <Card><EmptyState title="No employees" /></Card> : (
        <Card className="divide-y divide-line">
          {emps.data.results.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div><div className="font-semibold">{e.name}</div><div className="text-xs text-muted">{e.designation} · {e.department}</div></div>
              <div className="flex gap-1.5" role="radiogroup" aria-label={`Attendance for ${e.name}`}>
                {ST.map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={marks[e.id] === k} disabled={!canMark} onClick={() => setMarks({ ...marks, [e.id]: k })}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${marks[e.id] === k ? (k === "absent" ? "border-danger bg-danger-soft text-danger" : "border-emerald bg-mint text-emerald-dark") : "border-line bg-white text-muted hover:bg-canvas"}`}>{l}</button>
                ))}
              </div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

function Payroll() {
  const { propertyId } = useApp();
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const q = useQuery({ queryKey: ["payroll", propertyId, month], queryFn: () => api<{ rows: { employee: number; name: string; designation: string; monthly_salary: string; paid_days: string; absent: number; days_in_month: number; payable: string }[]; total: string }>("/hr/payroll/", { params: { property: propertyId, month } }) });
  return (
    <>
      <div className="mb-4 flex items-end gap-4"><Field label="Month"><Input type="month" value={month} max={todayIso().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /></Field>
        <Button variant="ghost" onClick={() => window.print()}>Print</Button></div>
      {q.isError && <ErrorState error={q.error} />}
      {q.isLoading ? <Skeleton className="h-48" /> : q.data && (
        <>
          <div className="mb-4 max-w-xs"><StatCard label="Total payable" value={inr(q.data.total)} tone="navy" hint="Salary × paid days ÷ days in month" /></div>
          <Card className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
            <thead className="bg-canvas text-left text-xs uppercase text-muted"><tr>{["Employee", "Monthly salary", "Paid days", "Absent", "Payable"].map((h, i) => <th key={h} className={`px-4 py-3 ${i > 0 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{q.data.rows.map((r) => (
              <tr key={r.employee}><td className="px-4 py-3"><div className="font-semibold">{r.name}</div><div className="text-xs text-muted">{r.designation}</div></td>
                <td className="px-4 py-3 text-right">{inr(r.monthly_salary)}</td><td className="px-4 py-3 text-right">{Number(r.paid_days)} / {r.days_in_month}</td>
                <td className="px-4 py-3 text-right">{r.absent}</td><td className="px-4 py-3 text-right font-bold">{inr(r.payable)}</td></tr>))}</tbody></table></Card>
        </>
      )}
    </>
  );
}

export default function Employees() {
  const [tab, setTab] = useState("staff");
  return (
    <>
      <PageHeader title="Employees" subtitle="Staff directory, daily attendance and payroll." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "staff", label: "Staff" }, { key: "attendance", label: "Attendance" }, { key: "payroll", label: "Payroll" }]} />
      {tab === "staff" && (
        <CrudPage endpoint="/hr/employees/" perm="hr" noun="employee" addLabel="Add employee"
          filters={[{ name: "is_active", label: "All staff", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }] }]}
          columns={[{ key: "name", label: "Name", render: (r) => <div><div className="font-semibold">{r.name}</div><div className="text-xs text-muted">{r.phone}</div></div> },
            { key: "designation", label: "Role" }, { key: "department", label: "Department" }, { key: "monthly_salary", label: "Salary", right: true, render: (r) => inr(r.monthly_salary) },
            { key: "is_active", label: "Status", render: (r) => (r.is_active ? "Active" : <span className="text-muted">Inactive</span>) }]}
          fields={[{ name: "name", label: "Full name", required: true }, { name: "phone", label: "Phone", half: true }, { name: "joined_on", label: "Joined on", type: "date", half: true },
            { name: "department", label: "Department", half: true }, { name: "designation", label: "Designation", half: true },
            { name: "monthly_salary", label: "Monthly salary (₹)", type: "number", required: true, defaultValue: 0 }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true }]} />
      )}
      {tab === "attendance" && <Attendance />}
      {tab === "payroll" && <Payroll />}
    </>
  );
}
