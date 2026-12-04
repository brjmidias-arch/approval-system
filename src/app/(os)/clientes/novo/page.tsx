import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/os/session";
import { lookups } from "@/lib/os/data";
import { PageHeader } from "@/components/os/ui";
import NewClientForm from "@/components/os/NewClientForm";

export default async function NovoCliente({ searchParams }: { searchParams: { lead?: string } }) {
  const user = await requireUser();
  const [{ members }, adAccounts, lead] = await Promise.all([
    lookups(),
    prisma.adAccount.findMany({ where: { clientId: null, isAgency: false, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    searchParams.lead ? prisma.lead.findUnique({ where: { id: searchParams.lead } }) : Promise.resolve(null),
  ]);
  return (
    <>
      <PageHeader title="Cliente novo" subtitle="Cadastre uma vez: tarefas de onboarding, linha do tempo, contrato e cobranças saem prontos." />
      <NewClientForm
        members={members}
        adAccounts={adAccounts}
        isAdmin={user.role === "ADMIN"}
        leadId={lead?.id ?? null}
        defaults={
          lead
            ? { name: lead.company || lead.name, instagram: lead.instagram ?? "", whatsapp: lead.phone ?? "", segment: lead.segment ?? "", city: lead.city ?? "", value: lead.value ? Number(lead.value) : undefined }
            : undefined
        }
      />
    </>
  );
}
