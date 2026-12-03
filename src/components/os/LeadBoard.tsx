"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { addLeadActivity, createLead, updateLead } from "@/app/(os)/actions";
import { CHANNELS, LEAD_STAGES } from "@/lib/os/constants";

export type LeadDTO = {
  id: string;
  name: string;
  company: string | null;
  phone: string | null;
  instagram: string | null;
  segment: string | null;
  city: string | null;
  channel: string;
  campaign: string | null;
  offer: string | null;
  stage: string;
  value: number | null;
  ownerId: string | null;
  nextActionAt: string | null;
  meetingAt: string | null;
  notes: string | null;
  lostReason: string | null;
  clientId: string | null;
  createdAt: string;
  activities: { id: string; type: string; body: string | null; createdBy: string | null; createdAt: string }[];
};

type Opt = { id: string; name: string };

export default function LeadBoard({ leads, members }: { leads: LeadDTO[]; members: Opt[] }) {
  const router = useRouter();
  const [local, setLocal] = useState(leads);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [, start] = useTransition();
  useEffect(() => setLocal(leads), [leads]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id);
    const stage = e.over?.id ? String(e.over.id) : null;
    if (!stage) return;
    const l = local.find((x) => x.id === id);
    if (!l || l.stage === stage) return;
    setLocal((p) => p.map((x) => (x.id === id ? { ...x, stage } : x)));
    start(async () => {
      await updateLead(id, { stage });
      router.refresh();
    });
  }

  const stages = LEAD_STAGES.filter((s) => showClosed || !["GANHO", "PERDIDO"].includes(s.key));
  const lead = local.find((l) => l.id === open);

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <button className="os-btn" onClick={() => setAdding(true)}>+ Lead</button>
        <label className="flex items-center gap-1.5 text-sm text-zinc-400">
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> mostrar ganhos e perdidos
        </label>
      </div>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-4">
          {stages.map((s) => {
            const items = local.filter((l) => l.stage === s.key);
            return (
              <Col key={s.key} id={s.key} label={s.label} count={items.length} total={items.reduce((a, l) => a + (l.value ?? 0), 0)}>
                {items.map((l) => (
                  <Drag key={l.id} id={l.id}>
                    <div onClick={() => setOpen(l.id)} className="cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1a] p-3 hover:border-white/20">
                      <div className="text-sm text-zinc-100">{l.company || l.name}</div>
                      {l.company && <div className="text-xs text-zinc-500">{l.name}</div>}
                      <div className="mt-1.5 flex flex-wrap gap-x-2 text-[11px] text-zinc-500">
                        <span>{CHANNELS[l.channel] ?? l.channel}</span>
                        {l.value ? <span className="text-emerald-300">R$ {l.value.toLocaleString("pt-BR")}</span> : null}
                        {l.meetingAt && <span className="text-violet-300">reunião {new Date(l.meetingAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>}
                        {l.nextActionAt && new Date(l.nextActionAt) < new Date() && <span className="text-red-300">follow-up vencido</span>}
                      </div>
                    </div>
                  </Drag>
                ))}
              </Col>
            );
          })}
        </div>
      </DndContext>
      {(adding || lead) && <LeadModal lead={adding ? null : lead!} members={members} onClose={() => { setAdding(false); setOpen(null); }} />}
    </div>
  );
}

function Col({ id, label, count, total, children }: { id: string; label: string; count: number; total: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`w-[250px] shrink-0 rounded-xl border p-2 ${isOver ? "border-violet-400/60 bg-violet-500/5" : "border-white/10 bg-[#131313]"}`}>
      <div className="flex justify-between px-2 py-1.5 text-xs">
        <span className="font-medium text-zinc-300">{label}</span>
        <span className="text-zinc-500">{count}{total ? ` · R$ ${Math.round(total).toLocaleString("pt-BR")}` : ""}</span>
      </div>
      <div className="space-y-2 min-h-[60px] max-h-[65vh] overflow-y-auto">{children}</div>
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

function LeadModal({ lead, members, onClose }: { lead: LeadDTO | null; members: Opt[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [f, setF] = useState({
    name: lead?.name ?? "",
    company: lead?.company ?? "",
    phone: lead?.phone ?? "",
    instagram: lead?.instagram ?? "",
    segment: lead?.segment ?? "",
    city: lead?.city ?? "",
    channel: lead?.channel ?? "ANUNCIO_FORMULARIO",
    campaign: lead?.campaign ?? "",
    offer: lead?.offer ?? "",
    stage: lead?.stage ?? "NOVO",
    value: lead?.value != null ? String(lead.value) : "",
    ownerId: lead?.ownerId ?? "",
    nextActionAt: lead?.nextActionAt?.slice(0, 10) ?? "",
    meetingAt: lead?.meetingAt?.slice(0, 16) ?? "",
    notes: lead?.notes ?? "",
    lostReason: lead?.lostReason ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const payload = { ...f, value: f.value ? Number(f.value) : null, ownerId: f.ownerId || null, nextActionAt: f.nextActionAt || null, meetingAt: f.meetingAt || null };

  const save = () =>
    start(async () => {
      const r = lead ? await updateLead(lead.id, payload) : await createLead(payload);
      if (!r.ok) return setErr(r.error);
      router.refresh();
      onClose();
    });

  const inp = (k: keyof typeof f, label: string, type = "text") => (
    <label><span className="os-label">{label}</span><input type={type} className="os-input py-1.5" value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/70 p-4 md:p-10" onMouseDown={onClose}>
      <div className="w-full max-w-3xl rounded-2xl border border-white/10 bg-[#141414] p-5" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">{lead ? lead.company || lead.name : "Novo lead"}</h2>
          <button onClick={onClose} className="text-xl text-zinc-500 hover:text-white">×</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {inp("name", "Nome do contato *")}
          {inp("company", "Empresa")}
          {inp("phone", "WhatsApp")}
          {inp("instagram", "Instagram")}
          {inp("segment", "Segmento")}
          {inp("city", "Cidade")}
          <label>
            <span className="os-label">Canal</span>
            <select className="os-input py-1.5" value={f.channel} onChange={(e) => set("channel", e.target.value)}>
              {Object.entries(CHANNELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {inp("campaign", "Campanha / criativo")}
          {inp("offer", "Oferta (ex.: pacote R$997)")}
          <label>
            <span className="os-label">Etapa</span>
            <select className="os-input py-1.5" value={f.stage} onChange={(e) => set("stage", e.target.value)}>
              {LEAD_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          {inp("value", "Valor mensal (R$)", "number")}
          <label>
            <span className="os-label">Responsável</span>
            <select className="os-input py-1.5" value={f.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
              <option value="">—</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          {inp("meetingAt", "Reunião", "datetime-local")}
          {inp("nextActionAt", "Próximo follow-up", "date")}
          {f.stage === "PERDIDO" && inp("lostReason", "Motivo da perda")}
        </div>
        <label className="block mt-3"><span className="os-label">Observações</span><textarea className="os-input" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
        {err && <p className="mt-2 text-xs text-red-300">{err}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="os-btn" disabled={pending || !f.name.trim()} onClick={save}>{pending ? "Salvando…" : "Salvar"}</button>
          {lead && !lead.clientId && <Link href={`/clientes/novo?lead=${lead.id}`} className="os-btn-ghost">Fechou! Virar cliente + onboarding →</Link>}
          {lead?.clientId && <Link href={`/clientes/${lead.clientId}`} className="os-btn-ghost">Ver cliente</Link>}
        </div>

        {lead && (
          <div className="mt-6 border-t border-white/10 pt-4">
            <h3 className="text-sm text-zinc-300 mb-2">Histórico</h3>
            <form
              className="flex gap-2 mb-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) return;
                start(async () => {
                  await addLeadActivity(lead.id, "MENSAGEM", note);
                  setNote("");
                  router.refresh();
                });
              }}
            >
              <input className="os-input py-1.5" placeholder="Registrar contato, resposta, objeção…" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="os-btn-ghost py-1.5">+</button>
            </form>
            <ul className="space-y-1.5 text-sm">
              {lead.activities.map((a) => (
                <li key={a.id} className="text-zinc-300">
                  <span className="text-xs text-zinc-500">{new Date(a.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {a.createdBy} · </span>
                  {a.body}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
