"use client";
import clsx from "clsx";
import { Loader2, X, Inbox } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { create } from "zustand";

/* ---------- Button ---------- */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "ghost" | "danger" | "soft"; size?: "sm" | "md"; loading?: boolean;
};
export function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...p }: BtnProps) {
  const v = {
    primary: "bg-emerald text-white hover:bg-emerald-dark shadow-[0_6px_16px_-6px_rgba(21,150,106,.55)]",
    dark: "bg-navy text-white hover:bg-navy-soft",
    ghost: "bg-white border border-line text-ink hover:bg-canvas",
    soft: "bg-mint text-emerald-dark hover:bg-[#cdeedd]",
    danger: "bg-danger text-white hover:opacity-90",
  }[variant];
  return (
    <button {...p} disabled={disabled || loading}
      className={clsx("inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm", v, className)}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}

/* ---------- Card / Stat ---------- */
export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
  <div {...p} className={clsx("rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(20,43,74,.04)]", className)} />;

export function StatCard({ label, value, icon, tone = "navy", hint }: {
  label: string; value: React.ReactNode; icon?: React.ReactNode; tone?: "navy" | "emerald" | "gold" | "info" | "danger"; hint?: string;
}) {
  const t = { navy: ["text-navy", "bg-canvas"], emerald: ["text-emerald", "bg-mint"], gold: ["text-[#b9801c]", "bg-gold-soft"],
    info: ["text-info", "bg-info-soft"], danger: ["text-danger", "bg-danger-soft"] }[tone];
  return (
    <Card className="flex items-start justify-between p-5">
      <div>
        <div className={clsx("text-[11px] font-bold uppercase tracking-wider", t[0])}>{label}</div>
        <div className="font-display mt-2 text-3xl font-extrabold text-ink">{value}</div>
        {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
      </div>
      {icon && <div className={clsx("grid h-11 w-11 place-items-center rounded-xl", t[0], t[1])}>{icon}</div>}
    </Card>
  );
}

/* ---------- Form controls ---------- */
const field = "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/20";
export const Input = ({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={clsx(field, className)} />;
export const Select = ({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={clsx(field, className)} />;
export const Textarea = ({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={clsx(field, className)} />;
export function Field({ label, required, error, children, hint }: { label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  );
}

/* ---------- Status badge (dot + label, never color alone) ---------- */
const TONES: Record<string, [string, string, string]> = {
  available: ["Ready", "bg-green", "bg-mint text-emerald-dark"],
  occupied: ["Occupied", "bg-info", "bg-info-soft text-info"],
  dirty: ["Dirty", "bg-gold", "bg-gold-soft text-[#9a6a10]"],
  cleaning: ["Cleaning", "bg-gold", "bg-gold-soft text-[#9a6a10]"],
  inspected: ["Inspected", "bg-emerald", "bg-mint text-emerald-dark"],
  maintenance: ["Maintenance", "bg-muted", "bg-canvas text-muted"],
  out_of_order: ["Out of order", "bg-danger", "bg-danger-soft text-danger"],
  confirmed: ["Confirmed", "bg-info", "bg-info-soft text-info"],
  checked_in: ["Checked in", "bg-emerald", "bg-mint text-emerald-dark"],
  checked_out: ["Checked out", "bg-muted", "bg-canvas text-muted"],
  cancelled: ["Cancelled", "bg-danger", "bg-danger-soft text-danger"],
  no_show: ["No show", "bg-gold", "bg-gold-soft text-[#9a6a10]"],
};
export function StatusBadge({ status }: { status: string }) {
  const [label, dot, cls] = TONES[status] || [status, "bg-muted", "bg-canvas text-muted"];
  return <span className={clsx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", cls)}><i className={clsx("h-1.5 w-1.5 rounded-full", dot)} />{label}</span>;
}
export const statusDot = (s: string) => (TONES[s]?.[1] ?? "bg-muted");

/* ---------- Skeleton / Empty / Error ---------- */
export const Skeleton = ({ className }: { className?: string }) => <div className={clsx("skeleton", className)} />;
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-mint text-emerald"><Inbox className="h-7 w-7" /></div>
      <div className="font-display text-base font-bold">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="rounded-2xl border border-danger/20 bg-danger-soft p-5 text-sm text-danger" role="alert">
      {(error as Error)?.message || "Could not load data."}
      {retry && <button onClick={retry} className="ml-3 font-semibold underline">Retry</button>}
    </div>
  );
}

/* ---------- Page header ---------- */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="font-display text-[28px] font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------- Drawer / Modal ---------- */
export function Drawer({ open, onClose, title, children, width = "max-w-lg" }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-navy/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside role="dialog" aria-modal="true" aria-label={title}
            className={clsx("absolute right-0 top-0 flex h-full w-full flex-col bg-white shadow-2xl", width)}
            initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "tween", duration: 0.2 }}>
            <header className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="font-display text-lg font-bold">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-canvas"><X className="h-5 w-5" /></button>
            </header>
            <div className="scroll-thin flex-1 overflow-y-auto p-6">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Confirm({ open, title, text, confirmLabel = "Confirm", danger, loading, onConfirm, onClose }: {
  open: boolean; title: string; text: string; confirmLabel?: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-navy/40 p-4" onClick={onClose}>
      <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display text-lg font-bold">{title}</h3>
        <p className="mt-2 text-sm text-muted">{text}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; kind: "ok" | "err" };
const useToasts = create<{ items: Toast[]; push: (t: Omit<Toast, "id">) => void; drop: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => { const id = Date.now() + Math.random(); set((s) => ({ items: [...s.items, { ...t, id }] })); setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), 4000); },
  drop: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));
export const toast = { ok: (text: string) => useToasts.getState().push({ text, kind: "ok" }), err: (text: string) => useToasts.getState().push({ text, kind: "err" }) };
export function ToastHost() {
  const items = useToasts((s) => s.items);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[70] flex flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className={clsx("max-w-sm rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg", t.kind === "ok" ? "bg-emerald" : "bg-danger")}>
            {t.kind === "ok" ? "✓ " : "! "}{t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
