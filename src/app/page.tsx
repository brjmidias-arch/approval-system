export const dynamic = "force-dynamic";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default function Home() {
  // sistema.brjmidias.com abre o BRJ OS; aprovacao.brjmidias.com continua abrindo o painel de aprovação.
  const host = headers().get("host") ?? "";
  redirect(host.startsWith("aprovacao.") ? "/admin" : "/painel");
}
