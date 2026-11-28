"use client";
import { useState } from "react";
import CrudPage from "@/components/CrudPage";
import Tabs from "@/components/Tabs";
import { PageHeader } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";

export default function Marketing() {
  const [tab, setTab] = useState("coupons");
  return (
    <>
      <PageHeader title="Sales & Marketing" subtitle="Coupons, corporate clients and travel agents." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "coupons", label: "Coupons" }, { key: "clients", label: "Corporate clients" }, { key: "agents", label: "Travel agents" }]} />
      {tab === "coupons" && (
        <CrudPage key="c" endpoint="/marketing/coupons/" perm="marketing" scoped={false} noun="coupon" addLabel="New coupon"
          columns={[
            { key: "code", label: "Code", render: (r) => <b className="font-mono">{r.code}</b> },
            { key: "description", label: "Offer" },
            { key: "value", label: "Discount", render: (r) => (r.kind === "percent" ? `${Number(r.value)}%` : inr(r.value)) },
            { key: "valid_to", label: "Valid until", render: (r) => (r.valid_to ? fmtDate(r.valid_to, { day: "2-digit", month: "short", year: "numeric" }) : "No expiry") },
            { key: "used_count", label: "Used", render: (r) => `${r.used_count}${r.usage_limit ? ` / ${r.usage_limit}` : ""}` },
            { key: "is_active", label: "Status", render: (r) => <span className={r.is_active ? "font-semibold text-emerald" : "text-muted"}>{r.is_active ? "Active" : "Off"}</span> },
          ]}
          fields={[
            { name: "code", label: "Coupon code", required: true, half: true, hint: "Guests type this at booking" },
            { name: "kind", label: "Type", type: "select", required: true, half: true, defaultValue: "percent", options: [{ value: "percent", label: "Percent off" }, { value: "flat", label: "Flat amount off" }] },
            { name: "value", label: "Value", type: "number", required: true, half: true }, { name: "min_amount", label: "Minimum booking (₹)", type: "number", half: true, defaultValue: 0 },
            { name: "valid_from", label: "Valid from", type: "date", half: true }, { name: "valid_to", label: "Valid until", type: "date", half: true },
            { name: "usage_limit", label: "Usage limit", type: "number", step: "1", hint: "Leave empty for unlimited" },
            { name: "description", label: "Description" }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true },
          ]} />
      )}
      {tab === "clients" && (
        <CrudPage key="cl" endpoint="/marketing/clients/" perm="marketing" scoped={false} noun="client" addLabel="Add client"
          columns={[{ key: "name", label: "Company" }, { key: "contact_person", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "gstin", label: "GSTIN" },
            { key: "discount_percent", label: "Corporate rate", render: (r) => `${Number(r.discount_percent)}% off` }]}
          fields={[{ name: "name", label: "Company name", required: true }, { name: "contact_person", label: "Contact person", half: true }, { name: "phone", label: "Phone", half: true },
            { name: "email", label: "Email", type: "email" }, { name: "gstin", label: "GSTIN" }, { name: "discount_percent", label: "Corporate discount %", type: "number", defaultValue: 0 }]} />
      )}
      {tab === "agents" && (
        <CrudPage key="ag" endpoint="/marketing/agents/" perm="marketing" scoped={false} noun="agent" addLabel="Add agent"
          columns={[{ key: "name", label: "Agency" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "commission_percent", label: "Commission", render: (r) => `${Number(r.commission_percent)}%` }]}
          fields={[{ name: "name", label: "Agency name", required: true }, { name: "phone", label: "Phone", half: true }, { name: "email", label: "Email", type: "email", half: true },
            { name: "commission_percent", label: "Commission %", type: "number", defaultValue: 0 }]} />
      )}
    </>
  );
}
