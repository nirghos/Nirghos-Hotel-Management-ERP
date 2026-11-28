"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Plus, Search } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, Paged } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { inr } from "@/lib/format";
import { Button, Card, Drawer, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, Textarea, toast } from "@/components/ui";

type Guest = { id: number; name: string; phone: string; email: string; country: string; id_type: string; id_number: string; is_vip: boolean;
  company: string; preferences: string; notes: string; address: string; total_visits: number; total_spent: string };

const schema = z.object({
  name: z.string().min(2, "Name is required"), phone: z.string().regex(/^[0-9+\-\s]{0,15}$/, "Invalid phone").optional(),
  email: z.string().email("Invalid email").or(z.literal("")).optional(), country: z.string().optional(), id_type: z.string().optional(),
  id_number: z.string().optional(), company: z.string().optional(), address: z.string().optional(), preferences: z.string().optional(),
  notes: z.string().optional(), is_vip: z.boolean().optional(),
});
type Form = z.infer<typeof schema>;

function GuestForm({ guest, onDone }: { guest?: Guest; onDone: () => void }) {
  const qc = useQueryClient();
  const f = useForm<Form>({ resolver: zodResolver(schema), defaultValues: guest ?? { country: "India" } });
  const m = useMutation({
    mutationFn: (v: Form) => api(guest ? `/guests/${guest.id}/` : "/guests/", { method: guest ? "PATCH" : "POST", body: v }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["guests"] }); toast.ok("Guest saved"); onDone(); },
    onError: (e: Error) => toast.err(e.message),
  });
  const e = f.formState.errors;
  return (
    <form onSubmit={f.handleSubmit((v) => m.mutate(v))} className="space-y-4">
      <Field label="Full name" required error={e.name?.message}><Input {...f.register("name")} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Mobile" error={e.phone?.message}><Input {...f.register("phone")} /></Field>
        <Field label="Email" error={e.email?.message}><Input type="email" {...f.register("email")} /></Field>
        <Field label="ID type"><Input placeholder="Aadhaar / Passport" {...f.register("id_type")} /></Field>
        <Field label="ID number"><Input {...f.register("id_number")} /></Field>
        <Field label="Country"><Input {...f.register("country")} /></Field>
        <Field label="Company"><Input {...f.register("company")} /></Field>
      </div>
      <Field label="Address"><Textarea rows={2} {...f.register("address")} /></Field>
      <Field label="Preferences" hint="Pillow type, floor, diet…"><Textarea rows={2} {...f.register("preferences")} /></Field>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" {...f.register("is_vip")} className="h-4 w-4 accent-emerald" />VIP guest</label>
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" loading={m.isPending}>Save guest</Button></div>
    </form>
  );
}

export default function Guests() {
  const { user } = useApp();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Guest | "new" | null>(null);
  const q = useQuery({ queryKey: ["guests", search, page], queryFn: () => api<Paged<Guest>>("/guests/", { params: { search, page } }), placeholderData: (p) => p });
  const pages = q.data ? Math.ceil(q.data.count / 25) : 1;
  return (
    <>
      <PageHeader title="Guests" subtitle="Profiles, preferences and stay history."
        actions={can(user, "guests.create") && <Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" />Add guest</Button>} />
      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted" />
        <Input className="pl-10" placeholder="Search name, phone, email, ID…" aria-label="Search guests" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      {q.isError && <ErrorState error={q.error} retry={() => q.refetch()} />}
      <Card className="overflow-hidden">
        {q.isLoading ? <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> :
          q.data?.results.length === 0 ? <EmptyState title="No guests found" text="Guests are created automatically when you make a booking, or add one here." /> : (
            <div className="scroll-thin overflow-x-auto"><table className="w-full min-w-[700px] text-sm">
              <thead className="bg-canvas text-left text-xs uppercase tracking-wide text-muted"><tr>{["Guest", "Contact", "ID", "Visits", "Spent"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {q.data?.results.map((g) => (
                  <tr key={g.id} className="cursor-pointer hover:bg-canvas/60" onClick={() => can(user, "guests.update") && setEdit(g)}>
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-full bg-navy text-xs font-bold text-white">{g.name[0]}</div>
                      <div><div className="font-semibold">{g.name}{g.is_vip && <Crown className="ml-1.5 inline h-3.5 w-3.5 text-gold" aria-label="VIP" />}</div><div className="text-xs text-muted">{g.company}</div></div></div></td>
                    <td className="px-4 py-3"><div>{g.phone || "—"}</div><div className="text-xs text-muted">{g.email}</div></td>
                    <td className="px-4 py-3 text-muted">{g.id_type ? `${g.id_type} ${g.id_number}` : "—"}</td>
                    <td className="px-4 py-3 font-semibold">{g.total_visits}</td>
                    <td className="px-4 py-3 font-semibold">{inr(g.total_spent)}</td>
                  </tr>
                ))}
              </tbody></table></div>
          )}
        {q.data && pages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm"><span className="text-muted">{q.data.count} guests</span>
            <div className="flex gap-2"><Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="py-1.5">{page} / {pages}</span><Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div></div>
        )}
      </Card>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add guest" : "Edit guest"}>
        {edit && <GuestForm key={edit === "new" ? "new" : edit.id} guest={edit === "new" ? undefined : edit} onDone={() => setEdit(null)} />}
      </Drawer>
    </>
  );
}
