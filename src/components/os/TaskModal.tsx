"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addTaskComment,
  createTask,
  deleteTask,
  getTaskDetail,
  moveTask,
  toggleTimer,
  updateTask,
  type TaskDTO,
} from "@/app/(os)/actions";
import { PRIORITY, TASK_STATUS, TASK_TYPES } from "@/lib/os/constants";
import { PROCESSO_BY_ID } from "@/lib/os/processos";

export type Opt = { id: string; name: string; color?: string | null };
type Detail = Awaited<ReturnType<typeof getTaskDetail>>;

function minutesLabel(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
}

export function Timer({ task, onChange }: { task: TaskDTO; onChange?: () => void }) {
  const [now, setNow] = useState(Date.now());
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!task.timerStartedAt) return;
    const i = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(i);
  }, [task.timerStartedAt]);
  const running = !!task.timerStartedAt;
  const total = task.spentMin + (running ? Math.round((now - new Date(task.timerStartedAt!).getTime()) / 60000) : 0);
  return (
    <button
      disabled={pending}
      onClick={(e) => {
        e.stopPropagation();
        start(async () => {
          await toggleTimer(task.id);
          onChange?.();
        });
      }}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${running ? "border-violet-400 text-violet-200 bg-violet-500/15" : "border-white/10 text-zinc-400 hover:text-white"}`}
      title={running ? "Pausar timer" : "Iniciar timer"}
    >
      {running ? "❚❚" : "▶"} {minutesLabel(total)}
      {task.estimateMin ? <span className="text-zinc-500">/ {minutesLabel(task.estimateMin)}</span> : null}
    </button>
  );
}

export default function TaskModal({
  taskId: initialId,
  members,
  clients,
  onClose,
}: {
  taskId: string;
  members: Opt[];
  clients: Opt[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [taskId, setTaskId] = useState(initialId);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<TaskDTO | null>(null);
  const [comment, setComment] = useState("");
  const [sub, setSub] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = () =>
    getTaskDetail(taskId)
      .then((d) => {
        setDetail(d);
        setForm(d.task);
      })
      .catch((e) => setErr(String(e.message ?? e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  const refresh = () => {
    load();
    router.refresh();
  };

  if (!form || !detail)
    return (
      <Shell onClose={onClose}>
        <div className="p-8 text-sm text-zinc-400">{err ?? "Carregando…"}</div>
      </Shell>
    );

  const save = (patch: Partial<TaskDTO>) => {
    setForm({ ...form, ...patch });
    start(async () => {
      const r = await updateTask(form.id, patch as never);
      if (!r.ok) setErr(r.error);
      router.refresh();
    });
  };
  const proc = form.processId ? PROCESSO_BY_ID[form.processId] : null;
  const step = proc && detail.task.processId ? proc.etapas.find((e) => e.etapa === form.title) : null;

  return (
    <Shell onClose={onClose}>
      <div className="flex items-start justify-between gap-3 border-b border-white/10 p-5">
        <div className="min-w-0 flex-1">
          {detail.parent && (
            <div className="text-xs text-zinc-500 mb-1">
              Subtarefa de <button onClick={() => setTaskId(detail.parent!.id)} className="text-zinc-300 hover:underline">{detail.parent.title}</button>
            </div>
          )}
          <input
            className="w-full bg-transparent text-lg font-semibold text-white outline-none"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            onBlur={() => form.title !== detail.task.title && save({ title: form.title })}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Timer task={form} onChange={refresh} />
            {proc && <span className="text-xs text-zinc-500">{proc.id} · {proc.nome}</span>}
            {pending && <span className="text-xs text-zinc-500">salvando…</span>}
          </div>
        </div>
        <button onClick={onClose} className="text-zinc-500 hover:text-white text-xl leading-none">×</button>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-[1fr_240px]">
        <div className="space-y-5 min-w-0">
          <div>
            <span className="os-label">Descrição</span>
            <textarea
              rows={6}
              className="os-input font-normal"
              value={form.description ?? ""}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              onBlur={() => form.description !== detail.task.description && save({ description: form.description })}
              placeholder="Roteiro, briefing, links do Drive, observações…"
            />
          </div>

          {step && (
            <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs text-zinc-400 space-y-1">
              <div className="text-zinc-300 font-medium">Como fazer (Manual de Processos)</div>
              {step.como && <p>{step.como}</p>}
              {step.pronto && <p><span className="text-zinc-500">Pronto quando:</span> {step.pronto}</p>}
              {step.atencao && <p className="text-amber-300/80">Atenção: {step.atencao}</p>}
            </div>
          )}

          <div>
            <span className="os-label">Links</span>
            <ul className="space-y-1">
              {form.links.map((l, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <a href={l.url} target="_blank" className="text-violet-300 hover:underline truncate">{l.label || l.url}</a>
                  <button className="text-xs text-zinc-500 hover:text-red-300" onClick={() => save({ links: form.links.filter((_, j) => j !== i) })}>remover</button>
                </li>
              ))}
            </ul>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const url = String(fd.get("url") ?? "").trim();
                if (!url) return;
                save({ links: [...form.links, { label: String(fd.get("label") ?? "").trim(), url }] });
                e.currentTarget.reset();
              }}
            >
              <input name="label" className="os-input" placeholder="Nome (Bruto, Drive, Referência…)" />
              <input name="url" className="os-input" placeholder="https://" />
              <button className="os-btn-ghost">+</button>
            </form>
          </div>

          <div>
            <span className="os-label">Subtarefas ({detail.subtasks.filter((s) => s.status === "CONCLUIDO").length}/{detail.subtasks.length})</span>
            <ul className="space-y-1">
              {detail.subtasks.map((s) => (
                <li key={s.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={s.status === "CONCLUIDO"}
                    onChange={(e) =>
                      start(async () => {
                        await moveTask(s.id, e.target.checked ? "CONCLUIDO" : "A_FAZER");
                        refresh();
                      })
                    }
                  />
                  <button onClick={() => setTaskId(s.id)} className={`text-left hover:underline ${s.status === "CONCLUIDO" ? "text-zinc-500 line-through" : "text-zinc-200"}`}>{s.title}</button>
                  <span className="ml-auto text-xs text-zinc-500">
                    {members.find((m) => m.id === s.assigneeId)?.name ?? ""} {s.dueDate ? `· ${s.dueDate.slice(8, 10)}/${s.dueDate.slice(5, 7)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!sub.trim()) return;
                start(async () => {
                  await createTask({ title: sub, parentId: form.id, clientId: form.clientId, assigneeId: form.assigneeId, type: form.type, dueDate: form.dueDate });
                  setSub("");
                  refresh();
                });
              }}
            >
              <input className="os-input" value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Nova subtarefa" />
              <button className="os-btn-ghost">+</button>
            </form>
          </div>

          <div>
            <span className="os-label">Comentários</span>
            <ul className="space-y-2">
              {detail.comments.map((c) => (
                <li key={c.id} className="rounded-lg bg-white/[0.03] px-3 py-2 text-sm">
                  <div className="text-xs text-zinc-500">
                    {c.author} · {new Date(c.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  </div>
                  <div className="text-zinc-200 whitespace-pre-wrap">{c.body}</div>
                </li>
              ))}
            </ul>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!comment.trim()) return;
                start(async () => {
                  await addTaskComment(form.id, comment);
                  setComment("");
                  refresh();
                });
              }}
            >
              <input className="os-input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Escreva um comentário" />
              <button className="os-btn-ghost">Enviar</button>
            </form>
          </div>
        </div>

        <div className="space-y-3">
          <Field label="Status">
            <select className="os-input" value={form.status} onChange={(e) => save({ status: e.target.value })}>
              {TASK_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Responsável">
            <select className="os-input" value={form.assigneeId ?? ""} onChange={(e) => save({ assigneeId: e.target.value || null })}>
              <option value="">Sem responsável</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Cliente">
            <select className="os-input" value={form.clientId ?? ""} onChange={(e) => save({ clientId: e.target.value || null })}>
              <option value="">Interno (BRJ)</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Tipo">
            <select className="os-input" value={form.type} onChange={(e) => save({ type: e.target.value })}>
              {Object.entries(TASK_TYPES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
            </select>
          </Field>
          <Field label="Prioridade">
            <select className="os-input" value={form.priority} onChange={(e) => save({ priority: e.target.value })}>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Prazo">
            <input type="date" className="os-input" value={form.dueDate ?? ""} onChange={(e) => save({ dueDate: e.target.value || null })} />
          </Field>
          <Field label="Tempo estimado (min)">
            <input
              type="number"
              className="os-input"
              value={form.estimateMin ?? ""}
              onChange={(e) => setForm({ ...form, estimateMin: e.target.value ? Number(e.target.value) : null })}
              onBlur={() => save({ estimateMin: form.estimateMin })}
            />
          </Field>
          {err && <p className="text-xs text-red-300">{err}</p>}
          <button
            className="w-full text-xs text-zinc-500 hover:text-red-300 pt-4"
            onClick={() => {
              if (!confirm("Excluir esta tarefa (e as subtarefas)?")) return;
              start(async () => {
                await deleteTask(form.id);
                router.refresh();
                onClose();
              });
            }}
          >
            Excluir tarefa
          </button>
        </div>
      </div>
    </Shell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="os-label">{label}</span>
      {children}
    </label>
  );
}

function Shell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/70 p-4 md:p-10" onMouseDown={onClose}>
      <div className="w-full max-w-4xl rounded-2xl border border-white/10 bg-[#141414] shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
