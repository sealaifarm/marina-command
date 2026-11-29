const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function today(): string {
  return toISODate(new Date());
}

export function parseISO(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function isoAt(dayOffset: number, time = "09:00"): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  const [h, m] = time.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function fmtDate(iso: string | null | undefined, opts: { weekday?: boolean; year?: boolean } = {}): string {
  if (!iso) return "—";
  const d = parseISO(iso);
  let s = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  if (opts.weekday) s = `${DAYS[d.getDay()]}, ${s}`;
  if (opts.year) s += `, ${d.getFullYear()}`;
  return s;
}

export function relDay(iso: string): string {
  const diff = daysBetween(today(), iso.slice(0, 10));
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return DAYS[parseISO(iso).getDay()];
  return fmtDate(iso);
}

export function fmtTime(t: string): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${pad(m)} ${ap}`;
}

export function fmtDateTime(isoStamp: string): string {
  const d = new Date(isoStamp);
  const day = relDay(toISODate(d));
  return `${day}, ${fmtTime(`${d.getHours()}:${d.getMinutes()}`)}`;
}

export function timeAgo(isoStamp: string): string {
  const diff = (Date.now() - new Date(isoStamp).getTime()) / 1000;
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return fmtDate(toISODate(new Date(isoStamp)), { year: true });
}

export function nights(arrival: string, departure: string): number {
  return Math.max(1, daysBetween(arrival, departure));
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  // half-open ranges [start, end)
  return aStart < bEnd && bStart < aEnd;
}

/** For use mid-sentence: "due today", "due Mon", "due Nov 25". */
export function relDayLc(iso: string): string {
  const s = relDay(iso);
  return s === "Today" || s === "Tomorrow" || s === "Yesterday" ? s.toLowerCase() : s;
}

export function timeAgoLc(isoStamp: string): string {
  const s = timeAgo(isoStamp);
  return s === "Just now" || s === "Yesterday" ? s.toLowerCase() : s;
}

/** "Today · Sun Nov 29", "Tomorrow · Mon Nov 30", "Yesterday · Sat Nov 28", otherwise "Wed Dec 2". */
export function fmtDay(iso: string): string {
  const d = parseISO(iso);
  const base = `${DAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const diff = daysBetween(today(), iso.slice(0, 10));
  if (diff === 0) return `Today · ${base}`;
  if (diff === 1) return `Tomorrow · ${base}`;
  if (diff === -1) return `Yesterday · ${base}`;
  return base;
}
