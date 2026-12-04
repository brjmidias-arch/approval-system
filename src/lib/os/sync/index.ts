import { prisma } from "@/lib/prisma";
import { syncCqc, syncMetaAds, syncWindsorTools } from "./sources";
import { generateRecurring } from "../recurring";
import { generateInvoices, markOverdue } from "../finance";
import { clientCards, teamLoad } from "../insights";
import { checkOnboardingDone, functionMap } from "../onboarding";
import { syncInstagram } from "./instagram";
import { PROCESSO_BY_ID } from "../processos";
import { typeFromFuncao } from "../constants";
import { isoWeek } from "../pantData";
import { addDays, brl, dayUTC, monthKey, shiftMonth, todayKey } from "../format";

type StepResult = { ok: boolean; info?: unknown; error?: string };

async function step(name: string, fn: () => Promise<unknown>, out: Record<string, StepResult>) {
  try {
    out[name] = { ok: true, info: await fn() };
  } catch (e) {
    out[name] = { ok: false, error: (e as Error).message };
  }
}

/** Alertas viram eventos na linha do tempo do cliente (1 por semana por tipo, sem repetir). */
async function writeAlerts(): Promise<number> {
  const cards = await clientCards();
  const wk = todayKey().slice(0, 8) + String(Math.ceil(Number(todayKey().slice(8)) / 7));
  let n = 0;
  for (const c of cards) {
    for (const f of c.health.flags.filter((x) => x.weight >= 15)) {
      const key = `alert:${c.id}:${f.text.replace(/\d+/g, "#")}:${wk}`;
      const r = await prisma.clientEvent.upsert({
        where: { dedupeKey: key },
        create: { clientId: c.id, type: "ALERTA", title: f.text, source: "SYNC", dedupeKey: key },
        update: {},
      });
      if (Date.now() - r.createdAt.getTime() < 60000) n++;
    }
  }
  // Pant: cliente vermelho = intervenção em 24 a 48h (uma tarefa por semana, só se não houver outra aberta).
  const red = cards.filter((c) => c.health.cls === "VERMELHO" && c.status === "ATIVO");
  if (red.length) {
    const proc = PROCESSO_BY_ID.CS03;
    const fmap = await functionMap();
    const today = dayUTC(todayKey());
    const week = isoWeek(todayKey());
    for (const c of red) {
      const open = await prisma.task.findFirst({ where: { clientId: c.id, processId: "CS03", status: { not: "CONCLUIDO" } } });
      if (open) continue;
      const recurKey = `CS03:${c.id}:${week}`;
      if (await prisma.task.findUnique({ where: { recurKey } })) continue;
      await prisma.task.create({
        data: {
          title: `Intervenção: ${c.name} está vermelho (${c.health.score})`,
          description: `${proc.objetivo}\n\nMotivos: ${c.health.flags.slice(0, 5).map((f) => f.text).join("; ")}\n\nEtapas:\n${proc.etapas.map((e) => `${e.n}. ${e.etapa}: ${e.como}`).join("\n")}`,
          clientId: c.id,
          assigneeId: fmap[proc.dono] ?? null,
          type: typeFromFuncao(proc.dono, proc.id),
          status: "A_FAZER",
          priority: "URGENTE",
          dueDate: addDays(today, 2),
          processId: "CS03",
          source: "RECORRENTE",
          recurKey,
          createdBy: "sistema",
        },
      });
      n++;
    }
  }
  return n;
}

/** Saldo de contas pagas por PIX: saldo de referência menos o gasto desde a data da referência. */
export async function pixBalances() {
  const accs = await prisma.adAccount.findMany({ where: { paymentType: "PIX", balanceRef: { not: null }, active: true } });
  const today = dayUTC(todayKey());
  const out = [];
  for (const a of accs) {
    const from = a.balanceRefAt ?? today;
    const spent = await prisma.metric.aggregate({
      where: { source: "META_ADS", accountId: a.id, metric: "spend", date: { gte: dayUTC(from.toISOString().slice(0, 10)) } },
      _sum: { value: true },
    });
    const last7 = await prisma.metric.aggregate({
      where: { source: "META_ADS", accountId: a.id, metric: "spend", date: { gte: addDays(today, -7), lt: today } },
      _sum: { value: true },
    });
    const remaining = Number(a.balanceRef) - (spent._sum.value ?? 0);
    const pace = (last7._sum.value ?? 0) / 7;
    out.push({ id: a.id, name: a.name, remaining: Math.max(0, remaining), pace, daysLeft: remaining <= 0 ? 0 : pace > 0 ? remaining / pace : null });
  }
  return out;
}

async function morningDigest(): Promise<boolean> {
  const chat = process.env.OS_TELEGRAM_CHAT_ID;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!chat || !token) return false;
  const [cards, load, pix] = await Promise.all([clientCards(), teamLoad(), pixBalances()]);
  const risk = cards.filter((c) => c.health.level !== "ok").sort((a, b) => a.health.score - b.health.score).slice(0, 6);
  const over = load.filter((m) => m.level === "sobrecarregado" || m.overdue > 0);
  const lowPix = pix.filter((p) => p.daysLeft != null && p.daysLeft < 3);
  const lines = [
    `<b>BRJ OS · bom dia</b>`,
    risk.length ? `\n<b>Clientes que pedem atenção</b>\n${risk.map((c) => `• ${c.name} (${c.health.score}): ${c.health.flags[0]?.text ?? ""}`).join("\n")}` : "\nTodos os clientes saudáveis.",
    over.length ? `\n<b>Equipe</b>\n${over.map((m) => `• ${m.name}: carga ${Math.round(m.load * 100)}%, ${m.overdue} atrasada(s)`).join("\n")}` : "",
    lowPix.length ? `\n<b>Saldo PIX acabando</b>\n${lowPix.map((p) => `• ${p.name}: ${p.remaining <= 0 ? "saldo esgotado" : `${brl(p.remaining)} (~${p.daysLeft!.toFixed(1)} dias)`}`).join("\n")}` : "",
    `\n${process.env.NEXTAUTH_URL ?? ""}/painel`,
  ];
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text: lines.filter(Boolean).join("\n"), parse_mode: "HTML", disable_web_page_preview: true }),
  });
  return true;
}

/** Atualização completa (rodada 2x ao dia: 8h e 18h). */
export async function runSync(trigger: "CRON" | "MANUAL" | "CLAUDE", opts: { days?: number; onlyMetrics?: boolean } = {}) {
  const run = await prisma.syncRun.create({ data: { trigger } });
  const out: Record<string, StepResult> = {};
  const days = opts.days ?? 7;

  // Atualização rápida (de hora em hora): só números de anúncios e redes sociais.
  if (opts.onlyMetrics) {
    await step("metaAds", () => syncMetaAds(days), out);
    await step("instagram", () => syncInstagram(days), out);
    await step("windsor", () => syncWindsorTools(days), out);
    return finish(run.id, out);
  }

  await step("metaAds", () => syncMetaAds(days), out);
  await step("instagram", () => syncInstagram(days), out);
  await step("cqc", () => syncCqc(days), out);
  await step("windsor", () => syncWindsorTools(days), out);
  await step("cobrancas", async () => ({ geradas: await generateInvoices(monthKey()), proximoMes: await generateInvoices(shiftMonth(monthKey(), 1)), atrasadas: await markOverdue() }), out);
  await step("recorrentes", () => generateRecurring(), out);
  await step("onboarding", async () => {
    const onb = await prisma.client.findMany({ where: { status: "ONBOARDING" }, select: { id: true } });
    let done = 0;
    for (const c of onb) if (await checkOnboardingDone(c.id)) done++;
    return { concluidos: done };
  }, out);
  await step("alertas", () => writeAlerts(), out);

  const hourSP = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  if (trigger === "CRON" && hourSP < 12) await step("resumoTelegram", () => morningDigest(), out);

  return finish(run.id, out);
}

async function finish(runId: string, out: Record<string, StepResult>) {
  const failed = Object.values(out).filter((s) => !s.ok).length;
  const withErrors = Object.values(out).some((s) => {
    const info = s.info as { errors?: string[] } | undefined;
    return info?.errors && info.errors.length > 0;
  });
  const status = failed === Object.keys(out).length ? "ERRO" : failed || withErrors ? "PARCIAL" : "OK";
  await prisma.syncRun.update({ where: { id: runId }, data: { finishedAt: new Date(), status, detail: JSON.parse(JSON.stringify(out)) } });
  return { id: runId, status, steps: out };
}
