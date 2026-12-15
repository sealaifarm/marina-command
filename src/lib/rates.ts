import type { MarinaSettings, Power, RateCard } from "../data/types";

/*
 * The slip price estimator. Every marina sets its own rate card in Settings > Rates;
 * the same numbers price new reservations and the quick quote on the Reservations page.
 */

export function defaultRates(nightly = 3.5): RateCard {
  return {
    nightly,
    weekly: round2(nightly * 6),
    monthly: round2(nightly * 18),
    seasonal: 95,
    annual: 150,
    seasonLabel: "May to October",
    minLength: 25,
    power30: 10,
    power50: 20,
    power100: 40,
    multihullPct: 50,
    taxPct: 0,
    longStayDiscounts: true,
    laborRate: 125,
  };
}

/** the marina's rate card, filling in anything saved before a setting existed */
export function ratesOf(s: Pick<MarinaSettings, "rates" | "transientRate">): RateCard {
  return { ...defaultRates(s.transientRate), ...(s.rates ?? {}) };
}

export type Term = "stay" | "monthly" | "seasonal" | "annual";

export interface QuoteInput {
  term: Term;
  length: number;
  multihull?: boolean;
  power?: Power | "none";
  /** nights, for a stay or a number of months for "monthly" */
  nights?: number;
  months?: number;
}

export interface QuoteLine { label: string; detail: string; amount: number }
export interface Quote {
  lines: QuoteLine[];
  subtotal: number;
  tax: number;
  total: number;
  /** length the price is based on (at least the minimum) */
  billedLength: number;
  /** for stays: what one night works out to */
  perNight: number | null;
  note: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const usd = (n: number) => `$${n % 1 ? n.toFixed(2) : n.toString()}`;

export function powerRate(card: RateCard, p: Power | "none" | undefined): number {
  return p === "30A" ? card.power30 : p === "50A" ? card.power50 : p === "100A" ? card.power100 : 0;
}

/**
 * Split a stay into months, weeks and nights. Longer periods are used whenever they cost the same or less,
 * so a guest never pays more for staying longer.
 */
export function splitStay(card: RateCard, nights: number): { months: number; weeks: number; nights: number } {
  if (!card.longStayDiscounts || nights < 1) return { months: 0, weeks: 0, nights: Math.max(0, nights) };
  let months = Math.floor(nights / 30);
  let rest = nights - months * 30;
  let weeks = Math.floor(rest / 7);
  let n = rest - weeks * 7;
  if (card.weekly > 0 && n * card.nightly >= card.weekly) { weeks += 1; n = 0; }
  if (card.monthly > 0 && weeks * card.weekly + n * card.nightly >= card.monthly) { months += 1; weeks = 0; n = 0; }
  return { months, weeks, nights: n };
}

export function estimate(card: RateCard, q: QuoteInput): Quote {
  const billedLength = Math.max(q.length || 0, card.minLength || 0);
  const lines: QuoteLine[] = [];
  const multi = q.multihull && card.multihullPct > 0 ? card.multihullPct / 100 : 0;
  const pr = powerRate(card, q.power);
  let note = "";

  const dock = (label: string, count: number, unit: string, rate: number) => {
    if (count <= 0 || rate <= 0) return;
    const amount = round2(count * rate * billedLength);
    lines.push({ label, detail: `${plural(count, unit)} × ${usd(rate)}/ft × ${billedLength} ft`, amount });
  };

  if (q.term === "stay") {
    const nights = Math.max(1, Math.round(q.nights ?? 1));
    const s = splitStay(card, nights);
    dock("Monthly rate", s.months, "month", card.monthly);
    dock("Weekly rate", s.weeks, "week", card.weekly);
    dock("Nightly rate", s.nights, "night", card.nightly);
    if (pr) lines.push({ label: `Shore power (${q.power})`, detail: `${plural(nights, "night")} × ${usd(pr)}`, amount: round2(nights * pr) });
  } else if (q.term === "monthly") {
    const months = Math.max(1, Math.round(q.months ?? 1));
    dock("Monthly rate", months, "month", card.monthly);
    if (pr) lines.push({ label: `Shore power (${q.power})`, detail: `${plural(months * 30, "night")} × ${usd(pr)}`, amount: round2(months * 30 * pr) });
  } else {
    const rate = q.term === "seasonal" ? card.seasonal : card.annual;
    if (rate > 0) lines.push({ label: q.term === "seasonal" ? `Season (${card.seasonLabel})` : "Annual slip", detail: `${usd(rate)}/ft × ${billedLength} ft`, amount: round2(rate * billedLength) });
    if (pr) note = "Shore power is billed separately for seasonal and annual slips.";
  }

  if (multi) {
    const dockage = lines.filter((l) => !l.label.startsWith("Shore power")).reduce((a, l) => a + l.amount, 0);
    if (dockage) lines.push({ label: "Multihull", detail: `${card.multihullPct}% of the slip fee`, amount: round2(dockage * multi) });
  }
  if (q.length && q.length < card.minLength) note = `Priced at the ${card.minLength} ft minimum.${note ? ` ${note}` : ""}`;

  const subtotal = round2(lines.reduce((a, l) => a + l.amount, 0));
  const tax = round2(subtotal * (card.taxPct || 0) / 100);
  const total = round2(subtotal + tax);
  const perNight = q.term === "stay" ? round2(total / Math.max(1, Math.round(q.nights ?? 1))) : null;
  return { lines, subtotal, tax, total, billedLength, perNight, note };
}
