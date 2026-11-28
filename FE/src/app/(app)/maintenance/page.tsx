"use client";
import CrudPage from "@/components/CrudPage";
import { PageHeader } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";

const PRIORITY: Record<string, string> = { low: "bg-canvas text-muted", medium: "bg-info-soft text-info", high: "bg-gold-soft text-[#9a6a10]", urgent: "bg-danger-soft text-danger" };
const STATUS: Record<string, string> = { open: "Open", in_progress: "In progress", done: "Done", cancelled: "Cancelled" };

export default function Maintenance() {
  return (
    <>
      <PageHeader title="Maintenance" subtitle="Work orders for rooms and equipment. Blocking a room removes it from sale until the work is done." />
      <CrudPage endpoint="/maintenance/work-orders/" perm="maintenance" noun="work order" addLabel="New work order"
        filters={[
          { name: "status", label: "All statuses", options: Object.entries(STATUS).map(([value, label]) => ({ value, label })) },
          { name: "priority", label: "All priorities", options: ["low", "medium", "high", "urgent"].map((v) => ({ value: v, label: v })) },
        ]}
        columns={[
          { key: "title", label: "Work", render: (r) => <div><div className="font-semibold">{r.title}</div><div className="text-xs text-muted">{r.room_name ? `Room ${r.room_name}` : "Common area"}{r.room_blocked && " · room blocked"}</div></div> },
          { key: "priority", label: "Priority", render: (r) => <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${PRIORITY[r.priority]}`}>{r.priority}</span> },
          { key: "status", label: "Status", render: (r) => STATUS[r.status] },
          { key: "assigned_to", label: "Assigned to" },
          { key: "due_date", label: "Due", render: (r) => (r.due_date ? fmtDate(r.due_date) : "—") },
          { key: "cost", label: "Cost", right: true, render: (r) => (Number(r.cost) ? inr(r.cost) : "—") },
        ]}
        fields={[
          { name: "title", label: "What needs fixing?", required: true },
          { name: "room", label: "Room (optional)", type: "select", source: { endpoint: "/rooms/", label: "number" }, half: true },
          { name: "priority", label: "Priority", type: "select", required: true, half: true, defaultValue: "medium", options: ["low", "medium", "high", "urgent"].map((v) => ({ value: v, label: v })) },
          { name: "status", label: "Status", type: "select", required: true, half: true, defaultValue: "open", options: Object.entries(STATUS).map(([value, label]) => ({ value, label })) },
          { name: "assigned_to", label: "Assigned to", half: true }, { name: "due_date", label: "Due date", type: "date", half: true },
          { name: "cost", label: "Cost (₹)", type: "number", half: true, defaultValue: 0 },
          { name: "description", label: "Details", type: "textarea" },
          { name: "block_room", label: "Take the room out of sale while work is open", type: "checkbox" },
        ]} />
    </>
  );
}
