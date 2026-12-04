"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { createTask, moveTask, type TaskDTO } from "@/app/(os)/actions";
import { PRIORITY, TASK_STATUS, TASK_TYPES } from "@/lib/os/constants";
import TaskModal, { Timer, type Opt } from "./TaskModal";

type View = "kanban" | "lista" | "pessoas";

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
function due(d: string | null, done = false) {
  if (!d) return { text: "", cls: "text-zinc-500" };
  const t = todayKey();
  const diff = Math.round((new Date(d).getTime() - new Date(t).getTime()) / 86400000);
  const txt = diff === 0 ? "hoje" : diff === 1 ? "amanhã" : diff === -1 ? "ontem" : `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  if (done) return { text: txt, cls: "text-zinc-500" };
  return { text: txt, cls: diff < 0 ? "text-red-300" : diff === 0 ? "text-amber-300" : "text-zinc-400" };
}

export default function TaskBoard({
  tasks,
  members,
  clients,
  fixedClientId,
  defaultView = "kanban",
  showDone = false,
  initialMember,
}: {
  tasks: TaskDTO[];
  members: Opt[];
  clients: Opt[];
  fixedClientId?: string;
  defaultView?: View;
  showDone?: boolean;
  initialMember?: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState<View>(defaultView);
  const [open, setOpen] = useState<string | null>(params.get("task"));
  const [q, setQ] = useState("");
  const [fm, setFm] = useState(params.get("pessoa") ?? initialMember ?? "");
  const [fc, setFc] = useState(fixedClientId ?? params.get("cliente") ?? "");
  const [ft, setFt] = useState("");
  const [onlyLate, setOnlyLate] = useState(false);
  const [local, setLocal] = useState(tasks);
  const [pending, start] = useTransition();
  useEffect(() => setLocal(tasks), [tasks]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const memberMap = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members]);
  const t0 = todayKey();

  const filtered = local.filter(
    (t) =>
      !t.parentId &&
      (!fm || (fm === "none" ? !t.assigneeId : t.assigneeId === fm)) &&
      (!fc || t.clientId === fc) &&
      (!ft || t.type === ft) &&
      (!onlyLate || (t.dueDate && t.dueDate < t0 && t.status !== "CONCLUIDO")) &&
      (!q || (t.title + " " + (t.clientName ?? "")).toLowerCase().includes(q.toLowerCase()))
  );

  function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id);
    const status = e.over?.id ? String(e.over.id) : null;
    if (!status) return;
    const t = local.find((x) => x.id === id);
    if (!t || t.status === status) return;
    setLocal((p) => p.map((x) => (x.id === id ? { ...x, status } : x)));
    start(async () => {
      await moveTask(id, status);
      router.refresh();
    });
  }

  const columns = TASK_STATUS.filter((s) => showDone || s.key !== "CONCLUIDO" || view === "kanban");

  return (
    <div>
      <QuickAdd members={members} clients={clients} fixedClientId={fixedClientId} />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex rounded-lg border border-white/10 p-0.5">
          {(["kanban", "lista", "pessoas"] as View[]).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`rounded-md px-3 py-1 text-sm ${view === v ? "bg-white/10 text-white" : "text-zinc-400"}`}>
              {v === "kanban" ? "Quadro" : v === "lista" ? "Lista" : "Por pessoa"}
            </button>
          ))}
        </div>
        <input className="os-input max-w-[200px] py-1.5" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="os-input max-w-[170px] py-1.5" value={fm} onChange={(e) => setFm(e.target.value)}>
          <option value="">Toda a equipe</option>
          <option value="none">Sem responsável</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {!fixedClientId && (
          <select className="os-input max-w-[190px] py-1.5" value={fc} onChange={(e) => setFc(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <select className="os-input max-w-[170px] py-1.5" value={ft} onChange={(e) => setFt(e.target.value)}>
          <option value="">Todos os tipos</option>
          {Object.entries(TASK_TYPES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-zinc-400">
          <input type="checkbox" checked={onlyLate} onChange={(e) => setOnlyLate(e.target.checked)} /> só atrasadas
        </label>
        <span className="text-xs text-zinc-500 ml-auto">{filtered.filter((t) => t.status !== "CONCLUIDO").length} abertas {pending && "· salvando…"}</span>
      </div>

      {view === "kanban" && (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {columns.map((col) => {
              const items = filtered.filter((t) => t.status === col.key);
              return (
                <Column key={col.key} id={col.key} label={col.label} count={items.length}>
                  {(col.key === "CONCLUIDO" ? items.slice(0, 30) : items).map((t) => (
                    <Draggable key={t.id} id={t.id}>
                      <TaskCard t={t} member={t.assigneeId ? memberMap[t.assigneeId] : undefined} onOpen={() => setOpen(t.id)} hideClient={!!fixedClientId} />
                    </Draggable>
                  ))}
                </Column>
              );
            })}
          </div>
        </DndContext>
      )}

      {view === "lista" && (
        <div className="rounded-xl border border-white/10 bg-[#151515] divide-y divide-white/5">
          {filtered.length === 0 && <div className="p-6 text-center text-sm text-zinc-500">Nenhuma tarefa.</div>}
          {filtered.map((t) => (
            <Row key={t.id} t={t} member={t.assigneeId ? memberMap[t.assigneeId] : undefined} onOpen={() => setOpen(t.id)} />
          ))}
        </div>
      )}

      {view === "pessoas" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[...members, { id: "", name: "Sem responsável", color: "#52525b" }].map((m) => {
            const items = filtered.filter((t) => (t.assigneeId ?? "") === m.id && t.status !== "CONCLUIDO");
            if (!items.length && !m.id) return null;
            return (
              <div key={m.id || "none"} className="rounded-xl border border-white/10 bg-[#151515]">
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                  <span className="text-sm font-medium text-white">{m.name}</span>
                  <span className="text-xs text-zinc-500">
                    {items.length} abertas · {items.filter((t) => t.dueDate && t.dueDate < t0).length} atrasadas
                  </span>
                </div>
                <div className="divide-y divide-white/5 max-h-[420px] overflow-y-auto">
                  {items.map((t) => (
                    <Row key={t.id} t={t} onOpen={() => setOpen(t.id)} compact />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open && <TaskModal taskId={open} members={members} clients={clients} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Column({ id, label, count, children }: { id: string; label: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`w-[290px] shrink-0 rounded-xl border p-2 ${isOver ? "border-violet-400/60 bg-violet-500/5" : "border-white/10 bg-[#131313]"}`}>
      <div className="flex items-center justify-between px-2 py-1.5 text-xs">
        <span className="font-medium text-zinc-300">{label}</span>
        <span className="text-zinc-500">{count}</span>
      </div>
      <div className="space-y-2 min-h-[60px] max-h-[72vh] overflow-y-auto pr-0.5">{children}</div>
    </div>
  );
}

function Draggable({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, zIndex: isDragging ? 50 : undefined, opacity: isDragging ? 0.85 : 1 }}
    >
      {children}
    </div>
  );
}

function TaskCard({ t, member, onOpen, hideClient }: { t: TaskDTO; member?: Opt; onOpen: () => void; hideClient?: boolean }) {
  const d = due(t.dueDate, t.status === "CONCLUIDO");
  return (
    <div onClick={onOpen} className={`cursor-pointer rounded-lg border bg-[#1a1a1a] p-3 hover:border-white/20 ${t.priority === "URGENTE" ? "border-red-500/40" : "border-white/10"}`}>
      <div className="flex items-start gap-2">
        <span className="text-sm">{TASK_TYPES[t.type]?.icon}</span>
        <div className="min-w-0 flex-1">
          {!hideClient && t.clientName && <div className="text-[11px] text-zinc-500 truncate">{t.clientName}</div>}
          <div className="text-sm text-zinc-100 leading-snug">{t.title}</div>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px]">
        {t.priority !== "NORMAL" && t.priority !== "BAIXA" && <span className="text-red-300">{PRIORITY[t.priority]?.label}</span>}
        <span className={d.cls}>{d.text}</span>
        {t.subtaskTotal > 0 && <span className="text-zinc-500">☑ {t.subtaskDone}/{t.subtaskTotal}</span>}
        {t.commentCount > 0 && <span className="text-zinc-500">💬 {t.commentCount}</span>}
        {t.timerStartedAt && <span className="text-violet-300">● em andamento</span>}
        <span className="ml-auto">
          {member && (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-black" style={{ background: member.color || "#a78bfa" }} title={member.name}>
              {member.name.slice(0, 2).toUpperCase()}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

function Row({ t, member, onOpen, compact }: { t: TaskDTO; member?: Opt; onOpen: () => void; compact?: boolean }) {
  const d = due(t.dueDate, t.status === "CONCLUIDO");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-3 px-4 py-2 hover:bg-white/[0.02]">
      <input
        type="checkbox"
        disabled={pending}
        checked={t.status === "CONCLUIDO"}
        onChange={(e) =>
          start(async () => {
            await moveTask(t.id, e.target.checked ? "CONCLUIDO" : "A_FAZER");
            router.refresh();
          })
        }
      />
      <span className="w-5 text-center text-sm">{TASK_TYPES[t.type]?.icon}</span>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={`text-sm ${t.status === "CONCLUIDO" ? "text-zinc-500 line-through" : "text-zinc-100"}`}>{t.title}</span>
        {t.clientName && <span className="ml-2 text-xs text-zinc-500">{t.clientName}</span>}
      </button>
      {!compact && <span className="text-xs text-zinc-500 whitespace-nowrap">{TASK_STATUS.find((s) => s.key === t.status)?.label}</span>}
      {!compact && <Timer task={t} onChange={() => router.refresh()} />}
      {!compact && member && <span className="text-xs text-zinc-400 w-20 truncate">{member.name}</span>}
      <span className={`text-xs w-14 text-right ${d.cls}`}>{d.text}</span>
    </div>
  );
}

function QuickAdd({ members, clients, fixedClientId }: { members: Opt[]; clients: Opt[]; fixedClientId?: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [type, setType] = useState("VIDEO");
  const [assigneeId, setA] = useState("");
  const [clientId, setC] = useState(fixedClientId ?? "");
  const [dueDate, setD] = useState("");
  const [priority, setP] = useState("NORMAL");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#151515] p-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createTask({ title, type, assigneeId: assigneeId || null, clientId: clientId || null, dueDate: dueDate || null, priority });
          if (!r.ok) return setErr(r.error);
          setTitle("");
          setErr(null);
          router.refresh();
        });
      }}
    >
      <input className="os-input flex-1 min-w-[320px] py-1.5" placeholder="+ Nova tarefa (ex.: Reels 03 · Black Friday)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <select className="os-input w-auto py-1.5" value={type} onChange={(e) => setType(e.target.value)}>
        {Object.entries(TASK_TYPES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
      </select>
      {!fixedClientId && (
        <select className="os-input w-auto py-1.5" value={clientId} onChange={(e) => setC(e.target.value)}>
          <option value="">Cliente…</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      <select className="os-input w-auto py-1.5" value={assigneeId} onChange={(e) => setA(e.target.value)}>
        <option value="">Responsável…</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <input type="date" className="os-input w-auto py-1.5" value={dueDate} onChange={(e) => setD(e.target.value)} />
      <select className="os-input w-auto py-1.5" value={priority} onChange={(e) => setP(e.target.value)}>
        {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
      <button className="os-btn py-1.5" disabled={pending || !title.trim()}>{pending ? "…" : "Criar"}</button>
      {err && <span className="text-xs text-red-300 w-full px-1">{err}</span>}
    </form>
  );
}
