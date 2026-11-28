"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { api, tokens } from "@/lib/api";
import { can, useApp, User } from "@/lib/store";
import { Button, Field, Input } from "@/components/ui";

const schema = z.object({ username: z.string().min(1, "Enter your username"), password: z.string().min(1, "Enter your password") });
type Form = z.infer<typeof schema>;

export default function Login() {
  const router = useRouter();
  const setUser = useApp((s) => s.setUser);
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });

  const submit = async (v: Form) => {
    setError("");
    try {
      const d = await api<{ access: string; refresh: string; user: User }>("/auth/login/", { method: "POST", body: v });
      tokens.set(d.access, d.refresh);
      setUser(d.user);
      const home = [["dashboard.view", "/dashboard"], ["frontdesk.view", "/front-desk"], ["reservations.view", "/reservations"], ["rooms.view", "/rooms"], ["housekeeping.view", "/housekeeping"], ["restaurant.view", "/restaurant"], ["finance.view", "/finance"]]
        .find(([perm]) => can(d.user, perm));
      router.replace(home ? home[1] : "/dashboard");
    } catch (e) {
      setError((e as Error).message === "No active account found with the given credentials" ? "Wrong username or password." : (e as Error).message);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/nirghos-icon.svg" alt="" className="h-11 w-11" />
          <span className="font-display text-xl font-extrabold">Nirghos</span>
        </div>
        <div>
          <h2 className="font-display text-4xl font-extrabold leading-tight">Manage Your Hotel.<br /><span className="text-green">Simplify Everything.</span></h2>
          <p className="mt-4 max-w-md text-white/70">Reservations, front desk, rooms, housekeeping and billing — one calm workspace for your whole team.</p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-sm">
          {["Visual booking timeline", "One-tap check-in", "Live room status"].map((t) => (
            <div key={t} className="rounded-xl border border-white/10 bg-white/5 p-3">{t}</div>
          ))}
        </div>
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald/20 blur-3xl" />
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={handleSubmit(submit)} className="w-full max-w-sm space-y-5" noValidate>
          <div>
            <h1 className="font-display text-3xl font-extrabold">Welcome back</h1>
            <p className="mt-1 text-sm text-muted">Sign in to Nirghos Hotel Management ERP</p>
          </div>
          {error && <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}
          <Field label="Username" error={errors.username?.message}><Input autoComplete="username" autoFocus {...register("username")} /></Field>
          <Field label="Password" error={errors.password?.message}><Input type="password" autoComplete="current-password" {...register("password")} /></Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
        </form>
      </div>
    </div>
  );
}
