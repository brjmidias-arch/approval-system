"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncNow } from "@/app/(os)/actions";

export default function SyncButton({ last, metricsOnly = false }: { last: string | null; metricsOnly?: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-zinc-500">{msg ?? (last ? `Atualizado ${last}` : "Ainda não sincronizado")}</span>
      <button
        className="os-btn-ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await syncNow(7, metricsOnly);
            setMsg(r.ok ? `Atualização: ${r.data}` : r.error);
            router.refresh();
          })
        }
      >
        {pending ? "Atualizando…" : "↻ Atualizar agora"}
      </button>
    </div>
  );
}
