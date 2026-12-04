import { HEALTH_CLASS, HEALTH_DIMS, type HealthClass, type HealthDim } from "@/lib/os/pant";

const bar = (v: number) => (v >= 7 ? "bg-emerald-400" : v >= 5 ? "bg-amber-400" : "bg-red-400");

export function ClassBadge({ cls, score }: { cls: HealthClass; score?: number }) {
  const c = HEALTH_CLASS[cls];
  const tone = cls === "VERDE" ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" : cls === "AMARELO" ? "bg-amber-500/15 text-amber-300 border-amber-500/30" : "bg-red-500/15 text-red-300 border-red-500/30";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium ${tone}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {c.label}{score !== undefined ? ` · ${score}` : ""}
    </span>
  );
}

/** Barras das 7 dimensões do health score. compact = mini-barras para tabelas. */
export function HealthDims({ dims, compact = false, cols = 1 }: { dims: Record<HealthDim, number>; compact?: boolean; cols?: 1 | 2 }) {
  if (compact)
    return (
      <div className="flex items-end gap-0.5" title={HEALTH_DIMS.map((d) => `${d.label}: ${dims[d.key]}`).join("\n")}>
        {HEALTH_DIMS.map((d) => (
          <span key={d.key} className="flex h-5 w-1.5 items-end rounded-sm bg-white/5">
            <span className={`w-full rounded-sm ${bar(dims[d.key])}`} style={{ height: `${Math.max(8, dims[d.key] * 10)}%` }} />
          </span>
        ))}
      </div>
    );
  return (
    <div className={cols === 2 ? "grid grid-cols-2 gap-x-4 gap-y-1.5" : "space-y-2"}>
      {HEALTH_DIMS.map((d) => (
        <div key={d.key} title={d.hint}>
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">{d.label}</span>
            <span className="text-zinc-400">{dims[d.key]}</span>
          </div>
          <div className="mt-0.5 h-1.5 rounded-full bg-white/5">
            <div className={`h-full rounded-full ${bar(dims[d.key])}`} style={{ width: `${dims[d.key] * 10}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
