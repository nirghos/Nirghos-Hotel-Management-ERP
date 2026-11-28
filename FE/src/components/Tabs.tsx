"use client";
import clsx from "clsx";

export default function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: string }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div role="tablist" className="scroll-thin mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={clsx("-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition",
            value === t.key ? "border-emerald text-emerald-dark" : "border-transparent text-muted hover:text-ink")}>{t.label}</button>
      ))}
    </div>
  );
}
