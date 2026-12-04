"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setClientInstagram } from "@/app/(os)/actions";

/** Edita o @ do Instagram e o id da conta (opcional) de um cliente. */
export default function InstagramLink({ clientId, instagram, igUserId }: { clientId: string; instagram: string | null; igUserId: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [ig, setIg] = useState(instagram ?? "");
  const [id, setId] = useState(igUserId ?? "");
  const [err, setErr] = useState<string | null>(null);
  if (!open)
    return (
      <button className="text-xs text-violet-300 hover:underline" onClick={() => setOpen(true)}>
        {instagram ? "editar" : "informar @"}
      </button>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <input className="os-input w-36 py-0.5 text-xs" placeholder="@perfil" value={ig} onChange={(e) => setIg(e.target.value)} />
      <input className="os-input w-36 py-0.5 text-xs" placeholder="id (opcional)" value={id} onChange={(e) => setId(e.target.value)} title="Id da conta profissional na Graph API. Em branco = o sistema descobre pelo @." />
      <button
        className="os-btn-ghost py-0.5 text-xs"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setClientInstagram(clientId, { instagram: ig, igUserId: id });
            if (!r.ok) return setErr(r.error);
            setOpen(false);
            router.refresh();
          })
        }
      >
        Salvar
      </button>
      {err && <span className="text-xs text-red-300">{err}</span>}
    </span>
  );
}
