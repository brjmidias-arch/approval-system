# BRJ OS · sistema operacional da BRJ Mídias

Construído dentro do Sistema de Aprovação (mesmo app, mesmo banco). Tudo que já existe continua igual:
`/admin`, `/aprovar/...`, `/revisar/...`, `/feed/...`, links dos clientes, bot do Telegram.

## Módulos

| Rota | O que tem |
|---|---|
| `/painel` | Visão do dia: clientes em atenção, carga da equipe, atrasadas, comercial e financeiro do mês, saldo PIX |
| `/orbita` | Sistema solar 3D dos clientes (WebGL): BRJ no centro, cada cliente é um planeta (tamanho = mensalidade, halo = saúde, luas = serviços, anel = onboarding), câmera livre, clique abre o cliente; cai para a versão 2D se o navegador não tiver WebGL |
| `/clientes` · `/clientes/novo` · `/clientes/[id]` | Ficha do cliente: visão geral, **linha do tempo** (passado + próximos 30 dias), tarefas, resultados (Meta Ads, CQC, Windsor, metas), financeiro, configurações. Cliente novo gera onboarding automático |
| `/resultados` | Painel de resultados de todos os clientes: Instagram (seguidores, ganho, alcance, interações, engajamento, posts, último post), tráfego (investido, CTR, leads, conversas, custo por resultado, comparação com o período anterior), melhores posts e conexões. Na ficha do cliente, aba Resultados, entram os gráficos e os posts do Instagram |
| `/roteirizacao` · `/roteirizacao/[cliente]` | Novo BRJ Operacional: períodos do mês (meta, prazo, captação, vídeo/arte), produção em kanban por etapa, calendário de todos os clientes, semanas (regra da quinta), lista com edição em massa, relatório (próximos 30 dias, atrasados, sem previsão, mensagem de cobrança). Editor de roteiro com layout padrão, prompt para o Claude, envio para a esteira, comentários e aprovação |
| `/cs` | Sucesso do cliente (Pant): carteira por cor com as 7 dimensões do health score, check-ins da semana por dia fixo, onboarding e kickoff (plano de 15 dias), renovações em 45 dias, expansão e rotinas |
| `/esteira` | Esteira de produção (substitui o Asana): quadro, lista e por pessoa, subtarefas, comentários, links, timer, prioridade |
| `/equipe` | Carga dos próximos 7 dias x capacidade, atrasadas, metas por tipo, entregas do mês por semana |
| `/comercial` | Funil, canais, CAC/CPL, KPIs diários e referências Pant, rituais, perdas por tipo, pipeline Pant (Entrada → Fechado/Perdido) com qualificação, pré-call, confirmações anti no-show e SPIN pós-call |
| `/anuncios` | Todas as contas de Meta Ads, CQC (eventos do conjunto de dados), saldo PIX, vínculos conta → cliente |
| `/financeiro` | MRR, margem, cobranças, lançamentos com classe de custo, contratos + PantFinance: indicadores (MRR novo, churn, ARR, TCV, CAC, LTV, payback, ponto de equilíbrio, EBITDA), competência x caixa, caixa 30/60/90, contas a pagar, reserva em fases 1/2/3 e BPO semanal |
| `/processos` | Manual de Processos (24 da BRJ + 6 da Pant: CS01 a CS04, COM01, FIN01) e aba Arsenal Pant com checklist de implantação |
| `/config` | Equipe, logins individuais (Admin x Equipe), função → pessoa, metas, integrações e histórico de atualizações |

Permissões: login **Admin** vê tudo; login **Equipe** não vê Financeiro, Configurações nem valores de contrato.

## Atualização automática (2x ao dia)

`GET /api/sync` roda: Meta Ads (Graph API, só leitura) → CQC (stats dos conjuntos de dados) → Windsor (ferramentas de cada cliente)
→ cobranças do mês → tarefas recorrentes da Rotina do Manual → fechamento de onboarding → alertas na linha do tempo → resumo das 8h no Telegram.

- Vercel Cron: 8h e 18h (horário de Brasília) — `vercel.json`
- Agendamento do Claude: `https://SEU-DOMINIO/api/sync?key=SYNC_SECRET&by=claude`
- Botão "Atualizar agora" no Painel / Anúncios / Configurações / Resultados
- **De hora em hora (7h às 23h)**: `.github/workflows/brj-os-metricas.yml` chama `/api/sync?slot=metricas` (só anúncios, Instagram e Windsor).
  Grátis no GitHub Actions; precisa dos secrets `BRJ_OS_URL` e `SYNC_SECRET` no repositório e só roda depois do merge na `main`.

### Instagram dos clientes
- Caminho grátis: o mesmo `META_ACCESS_TOKEN` dos anúncios, com as permissões `instagram_basic`, `instagram_manage_insights`,
  `pages_show_list`, `pages_read_engagement` e `business_management`. A página e o Instagram de cada cliente precisam estar
  atribuídos ao usuário do sistema no Gerenciador de Negócios da BRJ. O sync liga cada cliente ao Instagram pelo @ cadastrado.
- Sem token da Meta, o Instagram vem pelo Windsor (conector `instagram`, plano pago).

## Variáveis de ambiente novas (Vercel → Settings → Environment Variables)

```
META_ACCESS_TOKEN=      # token de usuário do sistema do Gerenciador de Negócios (ads_read) — Meta Ads + CQC
WINDSOR_API_KEY=        # opcional: Instagram/GMN/GA4 por cliente e plano B do Meta
CRON_SECRET=            # qualquer texto longo; a Vercel manda no header do cron
SYNC_SECRET=            # qualquer texto longo; usado pelo agendamento do Claude
OS_TELEGRAM_CHAT_ID=    # opcional: chat do Bruno no @brjads_bot para o resumo das 8h
```

## Colocar no ar (ordem importa)

0. **Backup** do banco de produção (Supabase → Database → Backups, ou `pg_dump`).
1. **Congelar o BRJ Operacional** no fim do dia (ninguém edita mais lá a partir daqui).
2. **Banco** (no computador, com `.env` contendo `DATABASE_URL`/`DIRECT_URL` de produção e as chaves do Supabase da roteirização):
   ```bash
   git clone https://github.com/brjmidias-arch/approval-system && cd approval-system
   git checkout brj-os && npm ci
   node scripts/brj-os/migrate.mjs                          # 001, 002, 003: só adiciona tabelas e colunas
   node scripts/brj-os/seed.mjs                             # equipe (Bruno e Júnior), funções, metas, contas, contas de anúncio
   node scripts/brj-os/import-roteirizacao.mjs              # segmento/cidade/Instagram dos clientes
   node scripts/brj-os/import-roteirizacao-full.mjs --dry   # conferir os números
   node scripts/brj-os/import-roteirizacao-full.mjs         # períodos, roteiros (mesmo id), comentários, tarefas
   ASANA_TOKEN=... node scripts/brj-os/import-asana.mjs           # simulação
   ASANA_TOKEN=... node scripts/brj-os/import-asana.mjs --gravar  # tarefas e leads do Asana
   ```
3. **Vercel → Settings → Environment Variables** (Production e Preview): `META_ACCESS_TOKEN`, `CRON_SECRET`, `SYNC_SECRET`,
   opcionais `WINDSOR_API_KEY` e `OS_TELEGRAM_CHAT_ID`. As que já existem (banco, NextAuth, Supabase, SMTP) continuam.
4. **Testar o preview** do branch `brj-os` (Vercel → Deployments): login, Painel, Roteirização, Aprovação de conteúdo.
5. **Merge** de `brj-os` na `main` → deploy de produção.
6. **Domínio**: Vercel → Domains → adicionar `sistema.<domínio da BRJ>` no mesmo projeto (CNAME `cname.vercel-dns.com`).
   `sistema.` abre o Painel; `aprovacao.` continua abrindo o painel de aprovação. O login vale por domínio.
7. **GitHub → Settings → Secrets and variables → Actions**: `BRJ_OS_URL` e `SYNC_SECRET` (atualização de hora em hora).
8. **Meta**: usuário do sistema com `ads_read`, `instagram_basic`, `instagram_manage_insights`, `pages_show_list`,
   `pages_read_engagement`, `business_management`; atribuir a ele contas de anúncio, páginas e Instagram dos clientes.
9. **Primeira atualização**: botão "Atualizar agora" no Painel; conferir Resultados → Conexões.
10. **Conferências no sistema**: `/config` (funções, capacidade, logins), `/anuncios` (conta → cliente, conta da BRJ, conjuntos do CQC),
    contratos em cada cliente → Financeiro.
11. **Segurança**: Supabase do sistema de aprovação → Settings → API Keys: criar uma secret key nova, trocar
    `SUPABASE_SERVICE_ROLE_KEY` na Vercel, redeploy e desativar as chaves antigas (a antiga aparece no código do BRJ Operacional).
12. Depois de uma semana sem problema: desligar brj-roteirizacao.vercel.app e parar de usar o Asana.

## Pendências de migração

- **BRJ Financeiro** (`brj-financeiro.vercel.app`) e **Fila de Edição** (`fila-edicao.vercel.app`): repositórios não estão no GitHub
  `brjmidias-arch`. Com acesso ao código/banco deles, escrever `scripts/brj-os/import-financeiro.mjs` (contratos, cobranças, lançamentos).
- **BRJ Operacional**: migrado para `/roteirizacao`. Rodar `import-roteirizacao-full.mjs` uma vez e, depois de conferir, parar de usar
  brj-roteirizacao.vercel.app. O Sistema de Aprovação passa a ler e gravar os roteiros no banco do OS (mesmos ids).

## Regras de negócio implementadas

- Entrega conta para quem era o responsável na hora de concluir (mesmo se o card mudar de dono depois).
- Tarefa-mãe conclui sozinha quando todas as subtarefas terminam; onboarding concluído → cliente vira Ativo + marco na linha do tempo.
- Health score Pant: Engajamento, Adoção, Resultado, Percepção de valor, Alinhamento de expectativa, Risco financeiro + Entrega BRJ (0 a 10).
  Média × 10 → Verde ≥ 70, Amarelo 50 a 69, Vermelho < 50. 1 sinal de churn = no mínimo amarelo; 2 ou 1 grave = vermelho.
  Vermelho gera tarefa de intervenção (CS03) com prazo de 48h no sync.
- Roteirização: uma etapa só por roteiro; concluído não muda data (previsão = data de postagem); distribuição sem domingo,
  sem dias seguidos e alternando feed e reels; enviar para produção cria as tarefas na esteira e a esteira avança o roteiro.
- Recorrentes (idempotentes): roteirização até dia 15, aprovação até dia 20, estratégia trimestral, GMN mensal até dia 7,
  relatório de tráfego às sextas, check-in semanal no dia fixo do cliente (CS02), revisão mensal da carteira (CS04),
  BPO financeiro semanal (FIN01), renovação 60 dias antes do fim, fechamento financeiro até dia 5.
- Sync de anúncios é **somente leitura**: nunca pausa, ativa ou altera campanhas.
