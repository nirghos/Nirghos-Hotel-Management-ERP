export const inr = (v: number | string | null | undefined) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(v || 0));

export const num = (v: number | string | null | undefined) => new Intl.NumberFormat("en-IN").format(Number(v || 0));

export const fmtDate = (d: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short" }) =>
  d ? new Date(d.toString().length === 10 ? d + "T00:00:00" : d).toLocaleDateString("en-IN", opts) : "-";

export const iso = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const todayIso = () => iso(new Date());
export const range = (a: string, b: string) => `${fmtDate(a)} - ${fmtDate(b)}`;

export const SOURCES: Record<string, string> = {
  walk_in: "Walk-in", phone: "Phone", website: "Website", corporate: "Corporate", travel_agent: "Travel agent",
  booking_com: "Booking.com", agoda: "Agoda", expedia: "Expedia", other: "Other",
};
