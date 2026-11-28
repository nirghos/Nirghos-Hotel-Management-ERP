"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { Button, Card, ErrorState, PageHeader, Select, Skeleton, toast } from "@/components/ui";

type HRoom = { id: number; number: string; type: string; floor: string; note: string; occupied: boolean; est_minutes: number; housekeeper: string | null };
type Board = { columns: Record<string, HRoom[]>; staff: { id: number; name: string }[] };

const COLS: { key: string; title: string; next?: [string, string]; tone: string }[] = [
  { key: "dirty", title: "Dirty", next: ["cleaning", "Start cleaning"], tone: "border-t-gold" },
  { key: "cleaning", title: "Cleaning", next: ["inspected", "Mark clean"], tone: "border-t-gold" },
  { key: "inspected", title: "Clean · inspection", next: ["available", "Approve → Ready"], tone: "border-t-emerald" },
  { key: "available", title: "Ready", tone: "border-t-green" },
  { key: "maintenance", title: "Maintenance / OOO", tone: "border-t-muted" },
];

export default function Housekeeping() {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [assign, setAssign] = useState<Record<number, string>>({});
  const q = useQuery({ queryKey: ["hk-board", propertyId], queryFn: () => api<Board>("/housekeeping/board/", { params: { property: propertyId } }), refetchInterval: 15_000 });
  const move = useMutation({
    mutationFn: (v: { id: number; status: string; housekeeper?: string; note?: string }) =>
      api(`/housekeeping/rooms/${v.id}/status/`, { method: "POST", body: { status: v.status, note: v.note, ...(v.housekeeper !== undefined ? { housekeeper: v.housekeeper || null } : {}) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hk-board"] }); qc.invalidateQueries({ queryKey: ["rooms"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const canEdit = can(user, "housekeeping.update");
  return (
    <>
      <PageHeader title="Housekeeping Board" subtitle="Dirty → Cleaning → Inspection → Ready. Updates appear for everyone within seconds." />
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.isLoading && <Skeleton className="h-96" />}
      {q.data && (
        <div className="scroll-thin grid auto-cols-[minmax(240px,1fr)] grid-flow-col gap-4 overflow-x-auto pb-3">
          {COLS.map((c) => {
            const rooms = [...(q.data.columns[c.key] ?? []), ...(c.key === "maintenance" ? q.data.columns.out_of_order ?? [] : [])];
            return (
              <section key={c.key} aria-label={c.title} className={`rounded-2xl border border-line border-t-4 bg-white/60 p-3 ${c.tone}`}>
                <h3 className="font-display mb-3 flex items-center justify-between px-1 font-bold">{c.title}<span className="rounded-full bg-white px-2 py-0.5 text-xs text-muted">{rooms.length}</span></h3>
                <div className="space-y-3">
                  {rooms.length === 0 && <p className="py-6 text-center text-xs text-muted">Nothing here</p>}
                  {rooms.map((r) => (
                    <Card key={r.id} className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="font-display text-2xl font-extrabold">{r.number}</div>
                        <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">{r.type}</span>
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        {r.occupied ? "● Guest in room" : "Vacant"} · ~{r.est_minutes} min {r.note && `· ${r.note}`}
                      </div>
                      {r.housekeeper && <div className="mt-2 text-xs font-semibold text-emerald-dark">Assigned: {r.housekeeper}</div>}
                      {canEdit && c.key === "dirty" && (
                        <Select aria-label={`Assign staff to room ${r.number}`} className="mt-3 !py-1.5 text-xs" value={assign[r.id] ?? ""} onChange={(e) => setAssign({ ...assign, [r.id]: e.target.value })}>
                          <option value="">Assign to…</option>{q.data.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </Select>
                      )}
                      {canEdit && c.next && (
                        <Button size="sm" className="mt-3 w-full" loading={move.isPending && move.variables?.id === r.id}
                          onClick={() => move.mutate({ id: r.id, status: c.next![0], housekeeper: c.key === "dirty" ? assign[r.id] ?? "" : undefined })}>{c.next[1]}</Button>
                      )}
                      {canEdit && c.key === "available" && !r.occupied && (
                        <Button size="sm" variant="ghost" className="mt-3 w-full" onClick={() => move.mutate({ id: r.id, status: "dirty" })}>Mark dirty</Button>
                      )}
                      {canEdit && c.key === "maintenance" && (
                        <Button size="sm" variant="soft" className="mt-3 w-full" onClick={() => move.mutate({ id: r.id, status: "dirty" })}>Back to service (needs cleaning)</Button>
                      )}
                    </Card>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
