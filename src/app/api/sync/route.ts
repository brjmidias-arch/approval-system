import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { runSync } from "@/lib/os/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Atualização dos dados do BRJ OS.
 * - Vercel Cron (8h e 18h): Authorization: Bearer CRON_SECRET
 * - Agendamento do Claude / chamada externa: ?key=SYNC_SECRET
 * - Botão "Atualizar agora" (usuário logado)
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const key = req.nextUrl.searchParams.get("key");
  const fromCron = !!process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`;
  const fromKey = !!process.env.SYNC_SECRET && key === process.env.SYNC_SECRET;
  const session = fromCron || fromKey ? null : await getServerSession(authOptions);
  if (!fromCron && !fromKey && !session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // slot=metricas: atualização rápida de hora em hora (anúncios + Instagram + Windsor), sem tarefas nem alertas
  const onlyMetrics = req.nextUrl.searchParams.get("slot") === "metricas";
  const days = Math.min(90, Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? (onlyMetrics ? 2 : 7))));
  const trigger = fromCron ? "CRON" : fromKey ? (req.nextUrl.searchParams.get("by") === "claude" ? "CLAUDE" : "MANUAL") : "MANUAL";
  const result = await runSync(trigger, { days, onlyMetrics });

  // Resposta curta e legível (o agendamento do Claude lê isto e resume).
  const resumo = Object.entries(result.steps).map(([k, v]) => ({
    etapa: k,
    ok: v.ok,
    ...(v.error ? { erro: v.error } : {}),
    ...(v.info && typeof v.info === "object" ? (v.info as object) : { info: v.info }),
  }));
  return NextResponse.json({ status: result.status, run: result.id, resumo });
}
