import { create } from "zustand";

export type User = {
  id: number; username: string; name: string; role: string | null; permissions: string[];
  tenant: { id: number; name: string; modules: string[]; currency: string; plan: string } | null;
  default_property: number | null;
};

type State = {
  user: User | null;
  propertyId: number | null;
  setUser: (u: User | null) => void;
  setProperty: (id: number) => void;
  hydrate: () => void;
};

export const useApp = create<State>((set) => ({
  user: null,
  propertyId: null,
  setUser: (user) => { if (user) localStorage.setItem("nh_user", JSON.stringify(user)); set({ user }); },
  setProperty: (id) => { localStorage.setItem("nh_property", String(id)); set({ propertyId: id }); },
  hydrate: () => {
    const u = localStorage.getItem("nh_user");
    const p = localStorage.getItem("nh_property");
    set({ user: u ? JSON.parse(u) : null, propertyId: p ? Number(p) : null });
  },
}));

export function can(user: User | null, code: string) {
  if (!user) return false;
  const p = user.permissions;
  return p.includes("*") || p.includes(code) || p.includes(code.split(".")[0] + ".*");
}
