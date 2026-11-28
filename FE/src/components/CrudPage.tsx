"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { Button, Card, Confirm, Drawer, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea, toast } from "@/components/ui";

type Row = Record<string, any>;
export type FieldDef = {
  name: string; label: string; type?: "text" | "number" | "date" | "textarea" | "select" | "checkbox" | "email" | "password" | "list";
  required?: boolean; requiredOnCreate?: boolean; hideOnEdit?: boolean; hint?: string; step?: string; defaultValue?: any;
  options?: { value: string | number; label: string }[]; source?: { endpoint: string; label?: string; params?: Record<string, any> }; half?: boolean;
};
export type Col = { key: string; label: string; render?: (r: Row) => React.ReactNode; right?: boolean };

function SourceSelect({ f, value, onChange }: { f: FieldDef; value: any; onChange: (v: string) => void }) {
  const { propertyId } = useApp();
  const q = useQuery({
    queryKey: ["src", f.source!.endpoint, propertyId], staleTime: 60_000,
    queryFn: () => api<Paged<Row>>(f.source!.endpoint, { params: { page_size: 200, property: propertyId, ...f.source!.params } }),
  });
  return (
    <Select value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">{q.isLoading ? "Loading…" : "Select…"}</option>
      {q.data?.results.map((r) => <option key={r.id} value={r.id}>{r[f.source!.label || "name"] ?? r.id}</option>)}
    </Select>
  );
}

export default function CrudPage({ endpoint, perm, columns, fields, scoped = true, addLabel = "Add", noun = "record", filters, rowActions,
  canAdd = true, canEdit = true, canDelete = true, searchable = true, extraParams, transformSave, onSaved }: {
  endpoint: string; perm: string; columns: Col[]; fields: FieldDef[]; scoped?: boolean; addLabel?: string; noun?: string;
  filters?: { name: string; label: string; options: { value: string; label: string }[] }[];
  rowActions?: (r: Row) => React.ReactNode; canAdd?: boolean; canEdit?: boolean; canDelete?: boolean; searchable?: boolean;
  extraParams?: Record<string, any>; transformSave?: (body: Row) => Row; onSaved?: () => void;
}) {
  const { user, propertyId } = useApp();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [flt, setFlt] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const [vals, setVals] = useState<Row>({});
  const [errs, setErrs] = useState<Record<string, string>>({});

  const key = [endpoint, scoped ? propertyId : 0, search, page, flt, extraParams];
  const q = useQuery({
    queryKey: key, placeholderData: (p) => p,
    queryFn: () => api<Paged<Row>>(endpoint, { params: { page, search, property: scoped ? propertyId : undefined, ...flt, ...extraParams } }),
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: [endpoint] }); onSaved?.(); };

  const open = (r: Row | "new") => {
    const v: Row = {};
    fields.forEach((f) => {
      const cur = r === "new" ? f.defaultValue : r[f.name];
      v[f.name] = f.type === "checkbox" ? Boolean(cur ?? false) : f.type === "list" ? (cur || []).join(", ") : cur ?? "";
    });
    setVals(v); setErrs({}); setEditing(r);
  };
  const save = useMutation({
    mutationFn: () => {
      const isNew = editing === "new";
      let body: Row = scoped && isNew ? { property: propertyId } : {};
      fields.forEach((f) => {
        if (!isNew && f.hideOnEdit) return;
        const v = vals[f.name];
        if (f.type === "checkbox") body[f.name] = v;
        else if (f.type === "list") body[f.name] = String(v).split(",").map((x) => x.trim()).filter(Boolean);
        else if (v === "" || v === undefined) { if (f.type === "select" || f.type === "date") body[f.name] = f.required ? v : null; else if (f.type !== "number" && f.type !== "password") body[f.name] = ""; }
        else body[f.name] = v;
      });
      if (transformSave) body = transformSave(body);
      return api(isNew ? endpoint : `${endpoint}${(editing as Row).id}/`, { method: isNew ? "POST" : "PATCH", body });
    },
    onSuccess: () => { toast.ok("Saved"); setEditing(null); refresh(); },
    onError: (e: Error) => toast.err(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`${endpoint}${id}/`, { method: "DELETE" }),
    onSuccess: () => { toast.ok("Deleted"); setDel(null); refresh(); },
    onError: (e: Error) => { toast.err(e.message); setDel(null); },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    fields.forEach((f) => {
      const need = f.required || (f.requiredOnCreate && editing === "new");
      if (need && !(f.type === "checkbox") && (vals[f.name] === "" || vals[f.name] == null)) er[f.name] = "Required";
      if (f.type === "number" && vals[f.name] !== "" && Number.isNaN(Number(vals[f.name]))) er[f.name] = "Enter a number";
    });
    setErrs(er);
    if (!Object.keys(er).length) save.mutate();
  };

  const pages = q.data ? Math.ceil(q.data.count / 25) : 1;
  const w = can(user, `${perm}.update`), c = can(user, `${perm}.create`), d = can(user, `${perm}.delete`);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {searchable && (
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted" />
            <Input className="pl-10" placeholder="Search…" aria-label="Search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
        )}
        {filters?.map((f) => (
          <Select key={f.name} aria-label={f.label} className="w-44" value={flt[f.name] ?? ""} onChange={(e) => { setFlt({ ...flt, [f.name]: e.target.value }); setPage(1); }}>
            <option value="">{f.label}</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        ))}
        {canAdd && c && <Button className="ml-auto" onClick={() => open("new")}><Plus className="h-4 w-4" />{addLabel}</Button>}
      </div>
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      <Card className="overflow-hidden">
        {q.isLoading ? <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-11" />)}</div> :
          !q.data?.results.length ? <EmptyState title={`No ${noun}s yet`} text={canAdd && c ? `Use “${addLabel}” to create the first one.` : undefined} /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted">
                  <tr>{columns.map((c) => <th key={c.key} className={`px-4 py-3 font-semibold ${c.right ? "text-right" : ""}`}>{c.label}</th>)}<th className="w-28 px-4 py-3" /></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {q.data.results.map((r) => (
                    <tr key={r.id} className="hover:bg-canvas/60">
                      {columns.map((c) => <td key={c.key} className={`px-4 py-3 ${c.right ? "text-right" : ""}`}>{c.render ? c.render(r) : String(r[c.key] ?? "—")}</td>)}
                      <td className="px-4 py-2"><div className="flex justify-end gap-1">
                        {rowActions?.(r)}
                        {canEdit && w && <button aria-label="Edit" className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink" onClick={() => open(r)}><Pencil className="h-4 w-4" /></button>}
                        {canDelete && d && <button aria-label="Delete" className="rounded-lg p-2 text-muted hover:bg-danger-soft hover:text-danger" onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {q.data && pages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm"><span className="text-muted">{q.data.count} total</span>
            <div className="flex gap-2"><Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="py-1.5">{page} / {pages}</span><Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div></div>
        )}
      </Card>

      <Drawer open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? addLabel : `Edit ${noun}`}>
        <form onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
          {fields.filter((f) => !(editing !== "new" && f.hideOnEdit)).map((f) => (
            <div key={f.name} className={f.half ? "col-span-1" : "col-span-2"}>
              {f.type === "checkbox" ? (
                <label className="flex items-center gap-2 pt-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-emerald" checked={!!vals[f.name]} onChange={(e) => setVals({ ...vals, [f.name]: e.target.checked })} />{f.label}</label>
              ) : (
                <Field label={f.label} required={f.required || (f.requiredOnCreate && editing === "new")} error={errs[f.name]} hint={f.hint}>
                  {f.type === "textarea" ? <Textarea rows={3} value={vals[f.name] ?? ""} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })} /> :
                    f.type === "select" && f.source ? <SourceSelect f={f} value={vals[f.name]} onChange={(v) => setVals({ ...vals, [f.name]: v })} /> :
                      f.type === "select" ? <Select value={vals[f.name] ?? ""} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })}><option value="">Select…</option>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select> :
                        <Input type={f.type === "list" ? "text" : f.type || "text"} step={f.step || (f.type === "number" ? "0.01" : undefined)} value={vals[f.name] ?? ""} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })} autoComplete="off" />}
                </Field>
              )}
            </div>
          ))}
          <div className="col-span-2 flex justify-end gap-2 pt-2"><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" loading={save.isPending}>Save</Button></div>
        </form>
      </Drawer>
      <Confirm open={!!del} danger title={`Delete this ${noun}?`} text="This cannot be undone." confirmLabel="Delete" loading={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} onClose={() => setDel(null)} />
    </>
  );
}
