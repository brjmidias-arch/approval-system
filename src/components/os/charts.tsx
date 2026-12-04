// Gráficos em SVG puro (sem dependência). Renderizam no servidor.

export function Sparkline({ data, width = 120, height = 32, color = "#a78bfa" }: { data: number[]; width?: number; height?: number; color?: string }) {
  if (!data.length) return null;
  const max = Math.max(...data, 1);
  const step = data.length > 1 ? width / (data.length - 1) : width;
  const pts = data.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / max) * (height - 4) - 2).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Barras agrupadas por categoria (ex.: entradas x saídas por mês). */
export function BarChart({
  labels,
  series,
  height = 180,
  format = (n: number) => String(Math.round(n)),
}: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
  height?: number;
  format?: (n: number) => string;
}) {
  const W = 600;
  const H = height;
  const pad = { l: 8, r: 8, t: 16, b: 22 };
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const groupW = (W - pad.l - pad.r) / Math.max(1, labels.length);
  const barW = Math.min(28, (groupW - 10) / series.length);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <line key={g} x1={pad.l} x2={W - pad.r} y1={pad.t + (H - pad.t - pad.b) * (1 - g)} y2={pad.t + (H - pad.t - pad.b) * (1 - g)} stroke="rgba(255,255,255,0.06)" />
        ))}
        {labels.map((lab, i) => {
          const gx = pad.l + i * groupW + (groupW - barW * series.length) / 2;
          return (
            <g key={lab}>
              {series.map((s, j) => {
                const v = s.values[i] ?? 0;
                const h = (v / max) * (H - pad.t - pad.b);
                return (
                  <rect key={s.name} x={gx + j * barW} y={H - pad.b - h} width={barW - 2} height={h} rx={3} fill={s.color}>
                    <title>{`${s.name} · ${lab}: ${format(v)}`}</title>
                  </rect>
                );
              })}
              <text x={pad.l + i * groupW + groupW / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#a1a1aa">
                {lab}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex gap-4 mt-1">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5 text-xs text-zinc-400">
            <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} /> {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Linha diária com área (ex.: gasto e resultados dos anúncios). */
export function AreaChart({ points, height = 140, color = "#a78bfa", format = (n: number) => String(Math.round(n)) }: { points: { label: string; value: number }[]; height?: number; color?: string; format?: (n: number) => string }) {
  const W = 600;
  const H = height;
  const pad = { l: 4, r: 4, t: 10, b: 18 };
  const max = Math.max(1, ...points.map((p) => p.value));
  const step = points.length > 1 ? (W - pad.l - pad.r) / (points.length - 1) : 0;
  const xy = points.map((p, i) => [pad.l + i * step, pad.t + (H - pad.t - pad.b) * (1 - p.value / max)] as const);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pad.l},${H - pad.b} ${line} ${pad.l + (points.length - 1) * step},${H - pad.b}`;
  const every = Math.ceil(points.length / 7);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
      <polygon points={area} fill={color} opacity={0.12} />
      <polyline points={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={2.5} fill={color}>
          <title>{`${points[i].label}: ${format(points[i].value)}`}</title>
        </circle>
      ))}
      {points.map((p, i) =>
        i % every === 0 ? (
          <text key={p.label} x={pad.l + i * step} y={H - 4} fontSize={10} fill="#71717a" textAnchor="middle">
            {p.label}
          </text>
        ) : null
      )}
    </svg>
  );
}

/** Funil horizontal (comercial). */
export function Funnel({ steps }: { steps: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <div className="space-y-2">
      {steps.map((s, i) => {
        const conv = i > 0 && steps[i - 1].value > 0 ? s.value / steps[i - 1].value : null;
        return (
          <div key={s.label} className="flex items-center gap-3">
            <div className="w-36 shrink-0 text-xs text-zinc-400 text-right">{s.label}</div>
            <div className="flex-1 h-6 rounded bg-white/5 overflow-hidden">
              <div className="h-full rounded flex items-center px-2 text-xs font-medium text-black" style={{ width: `${Math.max(4, (s.value / max) * 100)}%`, background: s.color ?? "#a78bfa" }}>
                {s.value}
              </div>
            </div>
            <div className="w-12 text-xs text-zinc-500 tabular-nums">{conv != null ? `${Math.round(conv * 100)}%` : ""}</div>
          </div>
        );
      })}
    </div>
  );
}
