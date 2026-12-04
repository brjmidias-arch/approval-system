// Preparação do banco de produção sem precisar de terminal: roda o seed e a migração do BRJ Operacional
// no servidor (com as variáveis da Vercel). Só administrador logado.
//   POST /api/os/setup?step=status | seed | rot-dry | rot
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { seed } from "../../../../../scripts/brj-os/core/seed.mjs";
import { importRoteirizacao } from "../../../../../scripts/brj-os/core/importRoteirizacao.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const u = session?.user as Partial<SessionUser> | undefined;
  if (!u?.id || (u.role ?? "ADMIN") !== "ADMIN") return NextResponse.json({ error: "Somente administrador." }, { status: 401 });
  const step = req.nextUrl.searchParams.get("step") ?? "status";
  const logs: string[] = [];
  const log = (...a: unknown[]) => logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  try {
    if (step === "status") {
      const mig = await prisma.$queryRawUnsafe<{ name: string }[]>(`SELECT name FROM "_brj_os_migrations" ORDER BY name`).catch(() => []);
      log("migrações:", mig.map((m) => m.name).join(", ") || "nenhuma");
      log("equipe:", await prisma.teamMember.count(), "· roteiros:", await prisma.script.count(), "· períodos:", await prisma.editorialPeriod.count());
      log("clientes:", await prisma.client.count(), "· com Instagram ligado:", await prisma.client.count({ where: { igUserId: { not: null } } }));
    } else if (step === "seed") {
      await seed(prisma, log);
    } else if (step === "rot-dry" || step === "rot") {
      await importRoteirizacao(prisma, { dry: step === "rot-dry", log });
    } else {
      return NextResponse.json({ error: "step inválido" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, step, logs });
  } catch (e) {
    return NextResponse.json({ ok: false, step, logs, error: (e as Error).message }, { status: 500 });
  }
}
