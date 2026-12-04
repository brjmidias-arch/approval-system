"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setFunctionAssignment, setMemberLogin, upsertMemberGoal, upsertTeamMember } from "@/app/(os)/actions";
import { ROLE_OPTIONS, TASK_TYPES } from "@/lib/os/constants";

type Member = {
  id: string;
  name: string;
  nickname: string | null;
  email: string | null;
  role: string;
  weeklyCapacityHours: number;
  color: string | null;
  active: boolean;
  monthlyCost: number | null;
  asanaGid: string | null;
  login: { email: string; role: string } | null;
  goals: { type: string; monthlyTarget: number }[];
};

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok = "Salvo.") =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? ok : r.error ?? "Erro");
      router.refresh();
    });
  return { pending, msg, run };
}

export function MemberCard({ m }: { m?: Member }) {
  const { pending, msg, run } = useAct();
  const [f, setF] = useState({
    name: m?.name ?? "",
    nickname: m?.nickname ?? "",
    email: m?.email ?? "",
    role: m?.role ?? ROLE_OPTIONS[0],
    weeklyCapacityHours: String(m?.weeklyCapacityHours ?? 40),
    color: m?.color ?? "#a78bfa",
    active: m?.active ?? true,
    monthlyCost: m?.monthlyCost != null ? String(m.monthlyCost) : "",
    asanaGid: m?.asanaGid ?? "",
  });
  const [login, setLogin] = useState({ email: m?.login?.email ?? m?.email ?? "", password: "", role: (m?.login?.role ?? "TEAM") as "ADMIN" | "TEAM" });
  const [goalType, setGoalType] = useState("VIDEO");
  const [goal, setGoal] = useState("");
  return (
    <div className="rounded-xl border border-white/10 bg-[#151515] p-4 space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className="os-label">Nome</span><input className="os-input py-1.5" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label><span className="os-label">Como chamamos</span><input className="os-input py-1.5" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} /></label>
        <label>
          <span className="os-label">Função principal</span>
          <select className="os-input py-1.5" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {ROLE_OPTIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label><span className="os-label">Capacidade (horas/semana)</span><input type="number" className="os-input py-1.5" value={f.weeklyCapacityHours} onChange={(e) => setF({ ...f, weeklyCapacityHours: e.target.value })} /></label>
        <label><span className="os-label">Custo mensal (R$)</span><input type="number" className="os-input py-1.5" value={f.monthlyCost} onChange={(e) => setF({ ...f, monthlyCost: e.target.value })} /></label>
        <label><span className="os-label">E-mail</span><input className="os-input py-1.5" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label><span className="os-label">Cor</span><input type="color" className="h-9 w-full rounded-lg border border-white/10 bg-transparent" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
        <label><span className="os-label">ID no Asana (para importar)</span><input className="os-input py-1.5" value={f.asanaGid} onChange={(e) => setF({ ...f, asanaGid: e.target.value })} /></label>
      </div>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-zinc-400"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> ativo</label>
        <button
          className="os-btn py-1.5"
          disabled={pending || !f.name}
          onClick={() => run(() => upsertTeamMember({ id: m?.id, ...f, weeklyCapacityHours: Number(f.weeklyCapacityHours) || 40, monthlyCost: f.monthlyCost ? Number(f.monthlyCost) : null }))}
        >
          {m ? "Salvar" : "Adicionar pessoa"}
        </button>
        {msg && <span className="text-xs text-zinc-400">{msg}</span>}
      </div>

      {m && (
        <>
          <div className="border-t border-white/10 pt-3">
            <div className="os-label">Login no sistema {m.login ? <span className="text-emerald-300">(ativo: {m.login.email})</span> : <span className="text-zinc-500">(sem login)</span>}</div>
            <div className="flex flex-wrap gap-2">
              <input className="os-input w-52 py-1.5" placeholder="e-mail de login" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} />
              <input className="os-input w-40 py-1.5" type="password" placeholder="nova senha" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} />
              <select className="os-input w-auto py-1.5" value={login.role} onChange={(e) => setLogin({ ...login, role: e.target.value as "ADMIN" | "TEAM" })}>
                <option value="TEAM">Equipe (sem financeiro)</option>
                <option value="ADMIN">Admin (vê tudo)</option>
              </select>
              <button className="os-btn-ghost py-1.5" disabled={pending || !login.email || !login.password} onClick={() => run(() => setMemberLogin(m.id, login.email, login.password, login.role), "Login salvo.")}>
                Salvar login
              </button>
            </div>
          </div>
          <div className="border-t border-white/10 pt-3">
            <div className="os-label">Metas mensais de entrega</div>
            <div className="flex flex-wrap gap-2 mb-2">
              {m.goals.map((g) => (
                <span key={g.type} className="rounded-md border border-white/10 px-2 py-1 text-xs text-zinc-300">
                  {TASK_TYPES[g.type]?.icon} {g.monthlyTarget}/mês
                  <button className="ml-1 text-zinc-600 hover:text-red-300" onClick={() => run(() => upsertMemberGoal(m.id, g.type, 0))}>×</button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <select className="os-input w-auto py-1.5" value={goalType} onChange={(e) => setGoalType(e.target.value)}>
                {Object.entries(TASK_TYPES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
              </select>
              <input type="number" className="os-input w-24 py-1.5" placeholder="qtd/mês" value={goal} onChange={(e) => setGoal(e.target.value)} />
              <button className="os-btn-ghost py-1.5" disabled={pending || !goal} onClick={() => { run(() => upsertMemberGoal(m.id, goalType, Number(goal))); setGoal(""); }}>+ meta</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function FunctionMap({ funcoes, assign, members }: { funcoes: string[]; assign: Record<string, string | null>; members: { id: string; name: string }[] }) {
  const { pending, msg, run } = useAct();
  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {funcoes.map((fn) => (
          <label key={fn} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2">
            <span className="text-sm text-zinc-300">{fn}</span>
            <select className="os-input w-40 py-1" disabled={pending} value={assign[fn] ?? ""} onChange={(e) => run(() => setFunctionAssignment(fn, e.target.value || null))}>
              <option value="">—</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      {msg && <p className="mt-2 text-xs text-zinc-400">{msg}</p>}
    </div>
  );
}
