// Formatação e datas no fuso de São Paulo.

export const TZ = "America/Sao_Paulo";

export function brl(v: number | string | null | undefined, opts: { compact?: boolean } = {}): string {
  const n = Number(v ?? 0);
  if (opts.compact && Math.abs(n) >= 10000) {
    return "R$ " + (n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil";
  }
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function num(v: number | null | undefined, digits = 0): string {
  return Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function pct(v: number | null | undefined, digits = 0): string {
  if (v == null || !isFinite(v)) return "—";
  return (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits }) + "%";
}

/** Data de hoje em SP como "YYYY-MM-DD". */
export function todayKey(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

/** Meia-noite (UTC) do dia de SP — bom para colunas @db.Date e comparações por dia. */
export function dayUTC(key: string): Date {
  return new Date(key + "T00:00:00.000Z");
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + n);
  return r;
}

/** Soma dias úteis (pula sábado e domingo). */
export function addBusinessDays(d: Date, n: number): Date {
  const r = new Date(d);
  let left = n;
  while (left > 0) {
    r.setUTCDate(r.getUTCDate() + 1);
    const w = r.getUTCDay();
    if (w !== 0 && w !== 6) left--;
  }
  return r;
}

export function startOfMonthUTC(d = new Date()): Date {
  const k = todayKey(d);
  return new Date(k.slice(0, 7) + "-01T00:00:00.000Z");
}

export function monthKey(d = new Date()): string {
  return todayKey(d).slice(0, 7);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${nomes[m - 1]}/${String(y).slice(2)}`;
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function fmtDate(d: Date | string | null | undefined, withYear = false): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    ...(withYear ? { year: "2-digit" } : {}),
  });
}

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function relDays(d: Date | null | undefined, now = dayUTC(todayKey())): string {
  if (!d) return "sem prazo";
  const n = daysBetween(now, new Date(d.toISOString().slice(0, 10) + "T00:00:00.000Z"));
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  return n > 0 ? `em ${n} dias` : `${-n} dias atrasada`;
}

export function hours(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
