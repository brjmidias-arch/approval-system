import Link from "next/link";
import { TONE } from "@/lib/os/constants";
import { initials } from "@/lib/os/format";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div>
        <h1 className="text-2xl font-semibold text-white tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-zinc-400 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className = "", title, action, href }: { children: React.ReactNode; className?: string; title?: React.ReactNode; action?: React.ReactNode; href?: string }) {
  return (
    <section className={`rounded-xl border border-white/10 bg-[#151515] ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
          <h2 className="text-sm font-medium text-zinc-200">{href ? <Link href={href} className="hover:text-white">{title} →</Link> : title}</h2>
          {action}
        </header>
      )}
      <div className={title || action ? "px-4 pb-4" : "p-4"}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "good" | "bad" | "warn" }) {
  const color = tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-red-300" : tone === "warn" ? "text-amber-300" : "text-white";
  return (
    <div className="rounded-xl border border-white/10 bg-[#151515] px-4 py-3">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className={`text-2xl font-semibold mt-1 tabular-nums ${color}`}>{value}</div>
      {hint && <div className="text-xs text-zinc-500 mt-1">{hint}</div>}
    </div>
  );
}

export function Badge({ children, tone = "zinc", className = "" }: { children: React.ReactNode; tone?: string; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${TONE[tone] ?? TONE.zinc} ${className}`}>{children}</span>;
}

export function Progress({ value, tone }: { value: number; tone?: string }) {
  const v = Math.max(0, Math.min(1, value));
  const color =
    tone ?? (value > 1.1 ? "bg-red-400" : value > 0.85 ? "bg-amber-400" : value > 0.4 ? "bg-emerald-400" : "bg-sky-400");
  return (
    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${v * 100}%` }} />
    </div>
  );
}

export function Avatar({ name, color, size = 24 }: { name: string; color?: string | null; size?: number }) {
  return (
    <span
      title={name}
      className="inline-flex items-center justify-center rounded-full font-semibold text-black shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4, background: color || "#a78bfa" }}
    >
      {initials(name)}
    </span>
  );
}

export function HealthBadge({ score, level }: { score: number; level: "ok" | "atencao" | "risco" }) {
  const tone = level === "ok" ? "emerald" : level === "atencao" ? "amber" : "red";
  return <Badge tone={tone}>{score}</Badge>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-sm text-zinc-500">{children}</div>;
}

export function Table({ head, children, className = "" }: { head: React.ReactNode[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-zinc-500 border-b border-white/10">
            {head.map((h, i) => (
              <th key={i} className="py-2 pr-3 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">{children}</tbody>
      </table>
    </div>
  );
}

export function Tabs({ items, active, base }: { items: { key: string; label: string }[]; active: string; base: string }) {
  return (
    <div className="flex gap-1 border-b border-white/10 mb-5 overflow-x-auto">
      {items.map((t) => (
        <Link
          key={t.key}
          href={`${base}${base.includes("?") ? "&" : "?"}tab=${t.key}`}
          className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${
            active === t.key ? "border-violet-400 text-white" : "border-transparent text-zinc-400 hover:text-white"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export function Delta({ cur, prev, inverse = false, format }: { cur: number | null; prev: number | null; inverse?: boolean; format?: (n: number) => string }) {
  if (cur == null || prev == null || prev === 0) return <span className="text-zinc-500">—</span>;
  const ch = cur / prev - 1;
  const good = inverse ? ch < 0 : ch > 0;
  const color = Math.abs(ch) < 0.05 ? "text-zinc-400" : good ? "text-emerald-300" : "text-red-300";
  return (
    <span className={color} title={format ? `antes: ${format(prev)}` : undefined}>
      {ch > 0 ? "▲" : "▼"} {Math.abs(Math.round(ch * 100))}%
    </span>
  );
}
