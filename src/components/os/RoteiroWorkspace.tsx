"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { bulkUpdateScripts, moveScriptStage } from "@/app/(os)/roteirizacao/actions";
import type { ClientEditorial, ScriptDTO } from "@/lib/os/roteiroData";
import { calendarIssues, effectiveDate, STAGE, STAGE_ORDER, STAGES, standardName, type StageKey } from "@/lib/os/roteiro";
import ScriptEditor from "./ScriptEditor";

type Opt = { id: string; name: string };
export type View = "producao" | "calendario" | "semanas" | "lista";

const TONE: Record<string, string> = {
  zinc: "bg-white/5 text-zinc-300",
  sky: "bg-sky-500/15 text-sky-300",
  violet: "bg-violet-500/15 text-violet-300",
  fuchsia: "bg-fuchsia-500/15 text-fuchsia-300",
  amber: "bg-amber-500/15 text-amber-300",
  orange: "bg-orange-500/15 text-orange-300",
  emerald: "bg-emerald-500/15 text-emerald-300",
};
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const ddmm = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
const addD = (s: string, n: number) => {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const monday = (s: string) => addD(s, -((new Date(s + "T00:00:00Z").getUTCDay() + 6) % 7));

export function StageBadge({ stage }: { stage: string }) {
  const st = STAGE[stage as StageKey];
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${TONE[st?.color ?? "zinc"]}`}>{st?.short ?? stage}</span>;
}

export default function RoteiroWorkspace({
  scripts,
  clients,
  members,
  month,
  views = ["producao", "calendario", "semanas", "lista"],
  initialView = "producao",
  fixedClientId,
}: {
  scripts: ScriptDTO[];
  clients: ClientEditorial[];
  members: Opt[];
  month: string;
  views?: View[];
  initialView?: View;
  fixedClientId?: string;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(initialView);
  const [open, setOpen] = useState<ScriptDTO | null>(null);
  const [draft, setDraft] = useState<{ clientId: string; month: string; type?: string; plannedDate?: string } | null>(null);
  const [fc, setFc] = useState(fixedClientId ?? "");
  const [ft, setFt] = useState("");
  const [fo, setFo] = useState("");
  const [q, setQ] = useState("");
  const [local, setLocal] = useState(scripts);
  useEffect(() => setLocal(scripts), [scripts]);
  const clientMap = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c])), [clients]);

  const list = local.filter(
    (s) =>
      (!fc || s.clientId === fc) &&
      (!ft || s.type === ft) &&
      (!fo || (fo === "none" ? !s.ownerId : s.ownerId === fo)) &&
      (!q || `${s.title ?? ""} ${s.clientName} ${s.editorialLine ?? ""}`.toLowerCase().includes(q.toLowerCase()))
  );

  // número do post no mês por cliente/tipo (para o nome padrão)
  const numbering = useMemo(() => {
    const out: Record<string, number> = {};
    const by: Record<string, ScriptDTO[]> = {};
    for (const s of local) (by[`${s.clientId}|${s.month}|${s.type}`] ??= []).push(s);
    for (const arr of Object.values(by)) {
      arr.sort((a, b) => (effectiveDate(a) ?? "9999").localeCompare(effectiveDate(b) ?? "9999") || a.order - b.order);
      arr.forEach((s, i) => (out[s.id] = i + 1));
    }
    return out;
  }, [local]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {views.length > 1 && <div className="flex rounded-lg border border-white/10 p-0.5">
          {views.map((v) => (
            <button key={v} onClick={() => setView(v)} className={`rounded-md px-3 py-1 text-sm ${view === v ? "bg-white/10 text-white" : "text-zinc-400"}`}>
              {v === "producao" ? "Produção" : v === "calendario" ? "Calendário" : v === "semanas" ? "Semanas" : "Lista"}
            </button>
          ))}
        </div>}
        <input className="os-input max-w-[200px] py-1.5" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        {!fixedClientId && (
          <select className="os-input max-w-[200px] py-1.5" value={fc} onChange={(e) => setFc(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <select className="os-input max-w-[130px] py-1.5" value={ft} onChange={(e) => setFt(e.target.value)}>
          <option value="">Vídeo e arte</option>
          <option value="VIDEO">🎬 Vídeo</option>
          <option value="ARTE">🎨 Arte</option>
        </select>
        <select className="os-input max-w-[170px] py-1.5" value={fo} onChange={(e) => setFo(e.target.value)}>
          <option value="">Todos os responsáveis</option>
          <option value="none">Sem responsável</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {fixedClientId && (
          <span className="ml-auto flex gap-2">
            <button className="os-btn py-1.5" onClick={() => setDraft({ clientId: fixedClientId, month, type: "VIDEO" })}>+ Roteiro de vídeo</button>
            <button className="os-btn-ghost py-1.5" onClick={() => setDraft({ clientId: fixedClientId, month, type: "ARTE" })}>+ Arte</button>
          </span>
        )}
      </div>

      {view === "producao" && <Kanban list={list} setLocal={setLocal} onOpen={setOpen} numbering={numbering} />}
      {view === "calendario" && (
        <Calendar
          list={list}
          month={month}
          clients={fc ? [clientMap[fc]].filter(Boolean) : clients}
          onOpen={setOpen}
          onCreate={fc ? (date) => setDraft({ clientId: fc, month, plannedDate: date }) : undefined}
        />
      )}
      {view === "semanas" && <Weeks list={list} month={month} clients={fc ? [clientMap[fc]].filter(Boolean) : clients} onOpen={setOpen} />}
      {view === "lista" && <ListView list={list} members={members} onOpen={setOpen} numbering={numbering} refresh={() => router.refresh()} />}

      {(open || draft) && (
        <ScriptEditor
          key={open?.id ?? "new"}
          script={open ?? undefined}
          draft={draft ?? undefined}
          client={clientMap[(open ?? draft)!.clientId] ?? { id: "", name: open?.clientName ?? "", code: null, color: null, city: null, segment: null, audience: null, toneOfVoice: null, procedures: [], promptBase: null, editorialLines: [], postsPerWeek: 3 }}
          members={members}
          onClose={() => {
            setOpen(null);
            setDraft(null);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Produção (kanban por etapa)

function Kanban({ list, setLocal, onOpen, numbering }: { list: ScriptDTO[]; setLocal: React.Dispatch<React.SetStateAction<ScriptDTO[]>>; onOpen: (s: ScriptDTO) => void; numbering: Record<string, number> }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const t0 = today();
  function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id);
    const stage = e.over?.id ? String(e.over.id) : null;
    const s = list.find((x) => x.id === id);
    if (!s || !stage || s.stage === stage) return;
    if (stage === "CAPTACAO" && s.type === "ARTE") return setErr("Arte não passa por captação.");
    setLocal((p) => p.map((x) => (x.id === id ? { ...x, stage } : x)));
    start(async () => {
      const r = await moveScriptStage(id, stage as StageKey);
      if (!r.ok) setErr(r.error);
      router.refresh();
    });
  }
  return (
    <>
      {err && <p className="mb-2 text-xs text-red-300">{err}</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-4">
          {STAGES.map((st) => {
            const items = list.filter((s) => s.stage === st.key).sort((a, b) => (effectiveDate(a) ?? "9999").localeCompare(effectiveDate(b) ?? "9999"));
            return (
              <Column key={st.key} id={st.key} label={st.label} count={items.length}>
                {(st.key === "CONCLUIDO" ? items.slice(-40) : items).map((s) => {
                  const date = effectiveDate(s);
                  const lateScript = s.scriptDeadline && s.scriptDeadline < t0 && STAGE_ORDER[s.stage as StageKey] <= STAGE_ORDER.ROTEIRIZACAO;
                  return (
                    <Drag key={s.id} id={s.id}>
                      <div onClick={() => onOpen(s)} className={`cursor-pointer rounded-lg border bg-[#1a1a1a] p-2.5 hover:border-white/20 ${lateScript ? "border-red-500/40" : "border-white/10"}`}>
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.clientColor || "#a78bfa" }} />
                          <span className="truncate">{s.clientName}</span>
                          <span className="ml-auto">{s.type === "ARTE" ? "🎨" : "🎬"} {String(numbering[s.id] ?? 0).padStart(2, "0")}</span>
                        </div>
                        <div className="mt-0.5 text-sm leading-snug text-zinc-100">{s.title || <span className="text-zinc-500">Sem título</span>}</div>
                        <div className="mt-1.5 flex flex-wrap gap-x-2 text-[11px]">
                          {date && <span className={s.postDate ? "text-emerald-300" : "text-zinc-400"}>{s.postDate ? "posta" : "prev."} {ddmm(date)}</span>}
                          {lateScript && <span className="text-red-300">roteiro atrasado</span>}
                          {s.stage === "AJUSTE" && s.stageNote && <span className="text-orange-300 truncate">⚠ {s.stageNote}</span>}
                          {s.taskCount > 0 && <span className="text-zinc-500">▤ {s.taskCount}</span>}
                          {s.commentCount > 0 && <span className="text-zinc-500">💬 {s.commentCount}</span>}
                        </div>
                      </div>
                    </Drag>
                  );
                })}
              </Column>
            );
          })}
        </div>
      </DndContext>
    </>
  );
}

function Column({ id, label, count, children }: { id: string; label: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`w-[240px] shrink-0 rounded-xl border p-2 ${isOver ? "border-violet-400/60 bg-violet-500/5" : "border-white/10 bg-[#131313]"}`}>
      <div className="flex justify-between px-1.5 py-1 text-xs">
        <span className="font-medium text-zinc-300">{label}</span>
        <span className="text-zinc-500">{count}</span>
      </div>
      <div className="min-h-[60px] max-h-[70vh] space-y-2 overflow-y-auto">{children}</div>
    </div>
  );
}

function Drag({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} style={{ transform: transform ? `translate3d(${transform.x}px,${transform.y}px,0)` : undefined, zIndex: isDragging ? 50 : undefined }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- Calendário do mês

function Calendar({ list, month, clients, onOpen, onCreate }: { list: ScriptDTO[]; month: string; clients: ClientEditorial[]; onOpen: (s: ScriptDTO) => void; onCreate?: (date: string) => void }) {
  const first = month + "-01";
  const start = monday(first);
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const days: string[] = [];
  for (let d = start; d <= last || days.length % 7 !== 0; d = addD(d, 1)) days.push(d);
  const byDay: Record<string, ScriptDTO[]> = {};
  for (const s of list) {
    const d = effectiveDate(s);
    if (d) (byDay[d] ??= []).push(s);
  }
  const t0 = today();
  const noDate = list.filter((s) => !effectiveDate(s));
  const issues = clients
    .map((c) => ({ c, issues: calendarIssues(list.filter((s) => s.clientId === c.id && effectiveDate(s)?.startsWith(month)).map((s) => ({ date: effectiveDate(s)!, type: s.type, title: s.title ?? "" })), c.postsPerWeek) }))
    .filter((x) => x.issues.length);
  return (
    <div className="space-y-4">
      {issues.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200 space-y-1">
          <div className="font-medium">Regras do calendário (sem domingo, sem dias seguidos, alternar feed e reels)</div>
          {issues.map((x) => <div key={x.c.id}>• <b>{x.c.name}</b>: {x.issues.join(" · ")}</div>)}
        </div>
      )}
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
          <div key={d} className="bg-[#151515] px-2 py-1.5 text-center text-xs text-zinc-500">{d}</div>
        ))}
        {days.map((d) => {
          const inMonth = d.startsWith(month);
          const items = byDay[d] ?? [];
          return (
            <div key={d} className={`group min-h-[110px] bg-[#121212] p-1.5 ${inMonth ? "" : "opacity-40"} ${d === t0 ? "ring-1 ring-inset ring-violet-400/60" : ""}`}>
              <div className="flex items-center justify-between text-[11px] text-zinc-500">
                <span className={d === t0 ? "text-violet-300 font-semibold" : ""}>{Number(d.slice(8))}</span>
                {onCreate && inMonth && (
                  <button onClick={() => onCreate(d)} className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-white">+</button>
                )}
              </div>
              <div className="mt-1 space-y-1">
                {items.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onOpen(s)}
                    className={`block w-full truncate rounded border-l-2 px-1.5 py-1 text-left text-[11px] ${s.postDate ? "bg-white/[0.06] text-zinc-100" : "border-dashed bg-white/[0.02] text-zinc-400"}`}
                    style={{ borderLeftColor: s.clientColor || "#a78bfa" }}
                    title={`${s.clientName} · ${s.title ?? ""} · ${STAGE[s.stage as StageKey]?.label}`}
                  >
                    {s.type === "ARTE" ? "🎨" : "🎬"} {clients.length > 1 ? `${s.clientCode || s.clientName.slice(0, 8)} · ` : ""}{s.title ?? "Sem título"}
                    <span className="block"><StageBadge stage={s.stage} /></span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-zinc-500">Linha cheia = data de postagem confirmada · tracejada = previsão.</p>
      {noDate.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-[#151515] p-3">
          <div className="text-xs text-zinc-400 mb-2">Sem data ({noDate.length})</div>
          <div className="flex flex-wrap gap-1.5">
            {noDate.map((s) => (
              <button key={s.id} onClick={() => onOpen(s)} className="rounded-md border border-white/10 px-2 py-1 text-xs text-zinc-300 hover:border-white/30">
                {s.type === "ARTE" ? "🎨" : "🎬"} {clients.length > 1 ? `${s.clientName} · ` : ""}{s.title ?? "Sem título"}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Semanas (regra da quinta)

const READY: StageKey[] = ["PRONTO_PROGRAMAR", "CONCLUIDO"];

function Weeks({ list, month, clients, onOpen }: { list: ScriptDTO[]; month: string; clients: ClientEditorial[]; onOpen: (s: ScriptDTO) => void }) {
  const t0 = today();
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const weeks: string[] = [];
  for (let w = monday(month + "-01"); w <= last; w = addD(w, 7)) weeks.push(w);
  const thisMon = monday(t0);
  const nextMon = addD(thisMon, 7);
  const thursdayPassed = new Date(t0 + "T00:00:00Z").getUTCDay() >= 4 || new Date(t0 + "T00:00:00Z").getUTCDay() === 0;
  const withPosts = clients.filter((c) => list.some((s) => s.clientId === c.id));
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-white/10 bg-[#151515] p-3 text-xs text-zinc-400">
        Regra BRJ: até <b className="text-zinc-200">quinta-feira</b>, todos os posts da semana seguinte prontos para programar ou já agendados.
        {thursdayPassed ? " Hoje a semana que vem já é cobrada." : " Ainda dá tempo até quinta."}
      </div>
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[#151515] text-left text-xs text-zinc-500">
              <th className="px-3 py-2 font-medium">Cliente</th>
              {weeks.map((w) => (
                <th key={w} className={`px-3 py-2 font-medium whitespace-nowrap ${w === nextMon ? "text-violet-300" : w === thisMon ? "text-zinc-300" : ""}`}>
                  {ddmm(w)} a {ddmm(addD(w, 6))}{w === nextMon ? " · próxima" : w === thisMon ? " · esta" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {withPosts.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="px-3 py-2 text-zinc-200 whitespace-nowrap">
                  {c.name}
                  <div className="text-[11px] text-zinc-500">{c.postsPerWeek} posts/semana</div>
                </td>
                {weeks.map((w) => {
                  const posts = list.filter((s) => s.clientId === c.id && (() => { const d = effectiveDate(s); return d && d >= w && d <= addD(w, 6); })()).sort((a, b) => effectiveDate(a)!.localeCompare(effectiveDate(b)!));
                  const notReady = posts.filter((s) => !READY.includes(s.stage as StageKey));
                  const cobrar = w === nextMon && thursdayPassed && (notReady.length > 0 || posts.length < c.postsPerWeek);
                  return (
                    <td key={w} className={`px-2 py-2 min-w-[170px] ${cobrar ? "bg-red-500/5" : ""}`}>
                      <div className="space-y-1">
                        {posts.map((s) => (
                          <button key={s.id} onClick={() => onOpen(s)} className="block w-full truncate rounded bg-white/[0.04] px-1.5 py-1 text-left text-[11px] text-zinc-200 hover:bg-white/[0.08]">
                            {ddmm(effectiveDate(s))} {s.type === "ARTE" ? "🎨" : "🎬"} {s.title ?? "Sem título"} <StageBadge stage={s.stage} />
                          </button>
                        ))}
                        {posts.length < c.postsPerWeek && w >= thisMon && <div className="text-[11px] text-amber-300">faltam {c.postsPerWeek - posts.length} post(s)</div>}
                        {cobrar && notReady.length > 0 && <div className="text-[11px] text-red-300">{notReady.length} não pronto(s) para programar</div>}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {withPosts.length === 0 && <p className="text-sm text-zinc-500">Nenhum post com data neste mês.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Lista com edição em massa

function ListView({ list, members, onOpen, numbering, refresh }: { list: ScriptDTO[]; members: Opt[]; onOpen: (s: ScriptDTO) => void; numbering: Record<string, number>; refresh: () => void }) {
  const [sel, setSel] = useState<string[]>([]);
  const [stage, setStage] = useState("");
  const [deadline, setDeadline] = useState("");
  const [owner, setOwner] = useState("");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const t0 = today();
  const sorted = [...list].sort((a, b) => a.clientName.localeCompare(b.clientName) || (effectiveDate(a) ?? "9999").localeCompare(effectiveDate(b) ?? "9999"));
  return (
    <div>
      {sel.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/5 p-2 text-sm">
          <span className="text-zinc-300">{sel.length} selecionado(s)</span>
          <select className="os-input w-auto py-1" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">Etapa…</option>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <input type="date" className="os-input w-auto py-1" value={deadline} onChange={(e) => setDeadline(e.target.value)} title="Prazo do roteiro" />
          <select className="os-input w-auto py-1" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Responsável…</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <button
            className="os-btn py-1"
            disabled={pending || (!stage && !deadline && !owner)}
            onClick={() =>
              start(async () => {
                const r = await bulkUpdateScripts(sel, { ...(stage ? { stage } : {}), ...(deadline ? { scriptDeadline: deadline } : {}), ...(owner ? { ownerId: owner } : {}) });
                setMsg(r.ok ? `${r.data} atualizado(s) (concluídos não mudam).` : r.error);
                setSel([]);
                refresh();
              })
            }
          >
            Aplicar
          </button>
          <button className="text-xs text-zinc-400" onClick={() => setSel([])}>limpar</button>
        </div>
      )}
      {msg && <p className="mb-2 text-xs text-zinc-400">{msg}</p>}
      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#151515]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-xs text-zinc-500">
              <th className="px-3 py-2"><input type="checkbox" checked={sel.length === sorted.length && sorted.length > 0} onChange={(e) => setSel(e.target.checked ? sorted.map((s) => s.id) : [])} /></th>
              <th className="py-2 pr-3 font-medium">Nome padrão</th>
              <th className="pr-3 font-medium">Cliente</th>
              <th className="pr-3 font-medium">Linha</th>
              <th className="pr-3 font-medium">Etapa</th>
              <th className="pr-3 font-medium">Prazo roteiro</th>
              <th className="pr-3 font-medium">Responsável</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {sorted.map((s) => (
              <tr key={s.id} className="hover:bg-white/[0.02]">
                <td className="px-3 py-2"><input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))} /></td>
                <td className="py-2 pr-3">
                  <button className="text-left text-zinc-100 hover:underline" onClick={() => onOpen(s)}>{standardName(s, effectiveDate(s), numbering[s.id] ?? 0)}</button>
                </td>
                <td className="pr-3 text-zinc-400 whitespace-nowrap">{s.clientName}</td>
                <td className="pr-3 text-zinc-400">{s.editorialLine ?? "—"}</td>
                <td className="pr-3"><StageBadge stage={s.stage} /></td>
                <td className={`pr-3 whitespace-nowrap ${s.scriptDeadline && s.scriptDeadline < t0 && STAGE_ORDER[s.stage as StageKey] <= STAGE_ORDER.ROTEIRIZACAO ? "text-red-300" : "text-zinc-400"}`}>{ddmm(s.scriptDeadline) || "—"}</td>
                <td className="pr-3 text-zinc-400">{members.find((m) => m.id === s.ownerId)?.name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && <div className="p-6 text-center text-sm text-zinc-500">Nenhum roteiro.</div>}
      </div>
    </div>
  );
}
