"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { Button, Card, ErrorState, Field, Input, PageHeader, Skeleton, Textarea, toast } from "@/components/ui";

type Prop = Record<string, any>;

function Hotel() {
  const { propertyId } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["property", propertyId], queryFn: () => api<Prop>(`/properties/${propertyId}/`) });
  const [f, setF] = useState<Prop>({});
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  const m = useMutation({
    mutationFn: () => api(`/properties/${propertyId}/`, { method: "PATCH", body: {
      name: f.name, address: f.address, city: f.city, state: f.state, phone: f.phone, email: f.email, gst_number: f.gst_number,
      check_in_time: f.check_in_time, check_out_time: f.check_out_time, policies: f.policies } }),
    onSuccess: () => { toast.ok("Hotel details saved"); qc.invalidateQueries({ queryKey: ["property"] }); qc.invalidateQueries({ queryKey: ["properties"] }); }, onError: (e: Error) => toast.err(e.message),
  });
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} />;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Card className="max-w-3xl p-6">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <div className="sm:col-span-2"><Field label="Hotel name" required><Input value={f.name ?? ""} onChange={set("name")} required /></Field></div>
        <div className="sm:col-span-2"><Field label="Address"><Textarea rows={2} value={f.address ?? ""} onChange={set("address")} /></Field></div>
        <Field label="City"><Input value={f.city ?? ""} onChange={set("city")} /></Field><Field label="State"><Input value={f.state ?? ""} onChange={set("state")} /></Field>
        <Field label="Phone"><Input value={f.phone ?? ""} onChange={set("phone")} /></Field><Field label="Email"><Input type="email" value={f.email ?? ""} onChange={set("email")} /></Field>
        <Field label="GSTIN" hint="Printed on invoices"><Input value={f.gst_number ?? ""} onChange={set("gst_number")} /></Field><div />
        <Field label="Check-in time"><Input type="time" value={(f.check_in_time ?? "").slice(0, 5)} onChange={set("check_in_time")} /></Field>
        <Field label="Check-out time"><Input type="time" value={(f.check_out_time ?? "").slice(0, 5)} onChange={set("check_out_time")} /></Field>
        <div className="sm:col-span-2"><Field label="Hotel policies" hint="Shown to staff; cancellation, pets, ID rules…"><Textarea rows={4} value={f.policies ?? ""} onChange={set("policies")} /></Field></div>
        <div className="sm:col-span-2 flex justify-end"><Button type="submit" loading={m.isPending}>Save changes</Button></div>
      </form>
    </Card>
  );
}

export default function Settings() {
  const [tab, setTab] = useState("hotel");
  return (
    <>
      <PageHeader title="Settings" subtitle="Hotel details, taxes, room types, users and roles." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "hotel", label: "Hotel" }, { key: "tax", label: "GST slabs" }, { key: "types", label: "Room types" }, { key: "users", label: "Users" }, { key: "roles", label: "Roles" }]} />
      {tab === "hotel" && <Hotel />}
      {tab === "tax" && (
        <>
          <p className="mb-4 max-w-2xl text-sm text-muted">GST on room tariff is picked from the slab matching the per-night rate. Example: up to ₹7,500 → 12%, above → 18%. Change anytime — nothing is hard-coded.</p>
          <CrudPage endpoint="/tax-rules/" perm="properties" noun="slab" addLabel="Add slab" searchable={false}
            columns={[{ key: "name", label: "Name" }, { key: "min_rate", label: "From (₹/night)" }, { key: "max_rate", label: "To (₹/night)", render: (r) => r.max_rate ?? "No limit" }, { key: "percent", label: "GST %", render: (r) => `${Number(r.percent)}%` }]}
            fields={[{ name: "name", label: "Name", required: true, defaultValue: "GST" }, { name: "min_rate", label: "From rate (₹)", type: "number", required: true, half: true, defaultValue: 0 },
              { name: "max_rate", label: "To rate (₹)", type: "number", half: true, hint: "Empty = no upper limit" }, { name: "percent", label: "GST %", type: "number", required: true }]} />
        </>
      )}
      {tab === "types" && (
        <CrudPage endpoint="/room-types/" perm="rooms" noun="room type" addLabel="Add room type"
          columns={[{ key: "name", label: "Type" }, { key: "base_rate", label: "Base rate / night", render: (r) => `₹${Number(r.base_rate).toLocaleString("en-IN")}` }, { key: "max_adults", label: "Max adults" }, { key: "room_count", label: "Rooms" }]}
          fields={[{ name: "name", label: "Type name", required: true }, { name: "base_rate", label: "Base rate (₹/night)", type: "number", required: true, half: true }, { name: "max_adults", label: "Max adults", type: "number", step: "1", half: true, defaultValue: 2 },
            { name: "max_children", label: "Max children", type: "number", step: "1", half: true, defaultValue: 1 }, { name: "description", label: "Description", type: "textarea" }]} />
      )}
      {tab === "users" && (
        <CrudPage endpoint="/auth/users/" perm="users" scoped={false} noun="user" addLabel="Add user"
          columns={[{ key: "username", label: "Username", render: (r) => <b>{r.username}</b> }, { key: "name", label: "Name", render: (r) => `${r.first_name} ${r.last_name}` }, { key: "role_name", label: "Role" },
            { key: "is_active", label: "Status", render: (r) => (r.is_active ? "Active" : <span className="text-muted">Disabled</span>) }]}
          fields={[{ name: "username", label: "Username", required: true, half: true }, { name: "role", label: "Role", type: "select", required: true, half: true, source: { endpoint: "/auth/roles/" } },
            { name: "first_name", label: "First name", half: true }, { name: "last_name", label: "Last name", half: true }, { name: "email", label: "Email", type: "email", half: true }, { name: "phone", label: "Phone", half: true },
            { name: "password", label: "Password", type: "password", requiredOnCreate: true, hint: "Min 8 characters. Leave empty to keep the current password." }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true }]} />
      )}
      {tab === "roles" && (
        <>
          <p className="mb-4 max-w-2xl text-sm text-muted">Permissions are comma-separated, e.g. <code>reservations.*, guests.view</code>. <code>*</code> means everything. Modules: dashboard, reservations, frontdesk, rooms, guests, housekeeping, restaurant, inventory, purchase, finance, invoices, hr, maintenance, marketing, reports, properties, users.</p>
          <CrudPage endpoint="/auth/roles/" perm="users" scoped={false} noun="role" addLabel="Add role" searchable={false}
            columns={[{ key: "name", label: "Role", render: (r) => <b>{r.name}</b> }, { key: "permissions", label: "Permissions", render: (r) => <span className="text-xs text-muted">{(r.permissions as string[]).join(", ")}</span> }]}
            fields={[{ name: "name", label: "Role name", required: true }, { name: "permissions", label: "Permissions", type: "list", required: true }]} />
        </>
      )}
    </>
  );
}
