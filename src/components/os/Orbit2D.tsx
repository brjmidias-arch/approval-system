"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export type OrbitClient = {
  id: string;
  name: string;
  code: string | null;
  status: string;
  services: string[];
  mrr: number;
  score: number;
  level: "ok" | "atencao" | "risco";
  flags: string[];
  spend7: number | null;
  results7: number | null;
  openTasks: number;
};

const LEVEL_COLOR = { ok: "#34d399", atencao: "#fbbf24", risco: "#f87171" };
const SERVICE_COLOR: Record<string, string> = {
  SOCIAL_MEDIA: "#a78bfa",
  TRAFEGO: "#38bdf8",
  GMN: "#4ade80",
  LANDING_PAGE: "#f472b6",
  CQC: "#facc15",
  SOFIA: "#fb923c",
  AGENTE_META: "#fb923c",
  POSICIONAMENTO: "#c4b5fd",
  CAPTACAO: "#e879f9",
};
const RING: Record<string, { r: number; label: string }> = {
  ONBOARDING: { r: 150, label: "Onboarding" },
  ATIVO: { r: 255, label: "Ativos" },
  PAUSADO: { r: 345, label: "Pausados" },
};

export default function Orbit2D({ clients }: { clients: OrbitClient[] }) {
  const router = useRouter();
  const [hover, setHover] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const size = 760;
  const c = size / 2;
  const maxMrr = Math.max(1, ...clients.map((x) => x.mrr));

  const nodes = useMemo(() => {
    const byRing: Record<string, OrbitClient[]> = {};
    for (const cl of clients) (byRing[RING[cl.status] ? cl.status : "ATIVO"] ??= []).push(cl);
    return Object.entries(byRing).flatMap(([status, list]) =>
      list.map((cl, i) => {
        const ang = (i / list.length) * Math.PI * 2 + (status === "ONBOARDING" ? 0.4 : status === "PAUSADO" ? 0.9 : 0);
        const r = RING[status].r;
        const size = 14 + Math.sqrt(cl.mrr / maxMrr) * 22;
        return { ...cl, x: c + Math.cos(ang) * r, y: c + Math.sin(ang) * r, size };
      })
    );
  }, [clients, c, maxMrr]);

  const hov = nodes.find((n) => n.id === hover);

  return (
    <div className="relative w-full" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto max-h-[78vh]">
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.55} />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity={0} />
          </radialGradient>
        </defs>
        {Object.entries(RING).map(([k, v]) => (
          <g key={k}>
            <circle cx={c} cy={c} r={v.r} fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 6" />
            <text x={c} y={c - v.r - 8} textAnchor="middle" fontSize={11} fill="#71717a">
              {v.label}
            </text>
          </g>
        ))}
        <circle cx={c} cy={c} r={90} fill="url(#core)" />
        <circle cx={c} cy={c} r={46} fill="#0f0f0f" stroke="#a78bfa" strokeWidth={1.5} />
        <text x={c} y={c - 2} textAnchor="middle" fontSize={15} fontWeight={700} fill="#fff">
          brj
        </text>
        <text x={c} y={c + 15} textAnchor="middle" fontSize={11} fill="#a1a1aa">
          mídias
        </text>

        <g style={{ transformOrigin: `${c}px ${c}px`, animation: "orbit-spin 240s linear infinite", animationPlayState: paused ? "paused" : "running" }}>
          {nodes.map((n) => (
            <g key={n.id}>
              <line x1={c} y1={c} x2={n.x} y2={n.y} stroke={hover === n.id ? "rgba(167,139,250,0.5)" : "rgba(255,255,255,0.03)"} />
            </g>
          ))}
          {nodes.map((n) => (
            <g
              key={n.id}
              className="cursor-pointer"
              onMouseEnter={() => setHover(n.id)}
              onMouseLeave={() => setHover(null)}
              onClick={() => router.push(`/clientes/${n.id}`)}
            >
              {n.services.map((s, i) => {
                const a = (i / Math.max(1, n.services.length)) * Math.PI * 2;
                return <circle key={s} cx={n.x + Math.cos(a) * (n.size + 7)} cy={n.y + Math.sin(a) * (n.size + 7)} r={3} fill={SERVICE_COLOR[s] ?? "#71717a"} />;
              })}
              <circle cx={n.x} cy={n.y} r={n.size} fill="#18181b" stroke={LEVEL_COLOR[n.level]} strokeWidth={hover === n.id ? 3 : 2} />
              <g style={{ transformOrigin: `${n.x}px ${n.y}px`, animation: "orbit-spin 240s linear infinite reverse", animationPlayState: paused ? "paused" : "running" }}>
                <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={Math.max(9, n.size * 0.5)} fontWeight={700} fill="#fff">
                  {(n.code || n.name).slice(0, 4).toUpperCase()}
                </text>
                <text x={n.x} y={n.y + n.size + 18} textAnchor="middle" fontSize={11} fill="#d4d4d8">
                  {n.name.length > 18 ? n.name.slice(0, 17) + "…" : n.name}
                </text>
              </g>
            </g>
          ))}
        </g>
      </svg>

      {hov && (
        <div className="pointer-events-none absolute left-4 top-4 w-72 rounded-xl border border-white/10 bg-[#141414]/95 p-4 text-sm shadow-xl backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">{hov.name}</span>
            <span className="text-xs font-semibold" style={{ color: LEVEL_COLOR[hov.level] }}>
              saúde {hov.score}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {hov.services.map((s) => (
              <span key={s} className="rounded px-1.5 py-0.5 text-[10px] text-black" style={{ background: SERVICE_COLOR[s] ?? "#a1a1aa" }}>
                {s.replace("_", " ").toLowerCase()}
              </span>
            ))}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs">
            <dt className="text-zinc-500">Mensalidade</dt>
            <dd className="text-right text-zinc-200">{hov.mrr.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd>
            <dt className="text-zinc-500">Tarefas abertas</dt>
            <dd className="text-right text-zinc-200">{hov.openTasks}</dd>
            {hov.spend7 != null && (
              <>
                <dt className="text-zinc-500">Anúncios 7d</dt>
                <dd className="text-right text-zinc-200">
                  {hov.spend7.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · {hov.results7} result.
                </dd>
              </>
            )}
          </dl>
          {hov.flags.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-amber-200">
              {hov.flags.slice(0, 3).map((f) => (
                <li key={f}>• {f}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> saudável</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> atenção</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-400" /> risco</span>
        <span className="text-zinc-600">|</span>
        {Object.entries(SERVICE_COLOR).filter(([k]) => k !== "AGENTE_META").map(([k, v]) => (
          <span key={k} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: v }} /> {k.replace("_", " ").toLowerCase()}</span>
        ))}
        <span className="text-zinc-600">· tamanho = mensalidade</span>
      </div>
    </div>
  );
}
