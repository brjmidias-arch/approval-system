# BRJ OS · sistema operacional da BRJ Mídias

Construído dentro do Sistema de Aprovação (mesmo app, mesmo banco). Tudo que já existe continua igual:
`/admin`, `/aprovar/...`, `/revisar/...`, `/feed/...`, links dos clientes, bot do Telegram.

## Módulos

| Rota | O que tem |
|---|---|
| `/painel` | Visão do dia: clientes em atenção, carga da equipe, atrasadas, comercial e financeiro do mês, saldo PIX |
| `/orbita` | Sistema solar 3D dos clientes (WebGL): BRJ no centro, cada cliente é um planeta (tamanho = mensalidade, halo = saúde, luas = serviços, anel = onboarding), câmera livre, clique abre o cliente; cai para a versão 2D se o navegador não tiver WebGL |
| `/clientes` · `/clientes/novo` · `/clientes/[id]` | Ficha do cliente: visão geral, **linha do tempo** (passado + próximos 30 dias), tarefas, resultados (Meta Ads, CQC, Windsor, metas), financeiro, configurações. Cliente novo gera onboarding automático |
| `/esteira` | Esteira de produção (substitui o Asana): quadro, lista e por pessoa, subtarefas, comentários, links, timer, prioridade |
| `/equipe` | Carga dos próximos 7 dias x capacidade, atrasadas, metas por tipo, entregas do mês por semana |
| `/comercial` | Funil, canais de aquisição, CAC/CPL (conta de anúncio da BRJ), pipeline arrastável, renovações |
| `/anuncios` | Todas as contas de Meta Ads, CQC (eventos do conjunto de dados), saldo PIX, vínculos conta → cliente |
| `/financeiro` | MRR, margem (faixas 30/35/50%), reserva (meta 3 meses de custo), cobranças automáticas, lançamentos, contratos |
| `/processos` | Manual de Processos (24 processos, 161 etapas) — fonte das tarefas de onboarding e recorrentes |
| `/config` | Equipe, logins individuais (Admin x Equipe), função → pessoa, metas, integrações e histórico de atualizações |

Permissões: login **Admin** vê tudo; login **Equipe** não vê Financeiro, Configurações nem valores de contrato.

## Atualização automática (2x ao dia)

`GET /api/sync` roda: Meta Ads (Graph API, só leitura) → CQC (stats dos conjuntos de dados) → Windsor (ferramentas de cada cliente)
→ cobranças do mês → tarefas recorrentes da Rotina do Manual → fechamento de onboarding → alertas na linha do tempo → resumo das 8h no Telegram.

- Vercel Cron: 8h e 18h (horário de Brasília) — `vercel.json`
- Agendamento do Claude: `https://SEU-DOMINIO/api/sync?key=SYNC_SECRET&by=claude`
- Botão "Atualizar agora" no Painel / Anúncios / Configurações

## Variáveis de ambiente novas (Vercel → Settings → Environment Variables)

```
META_ACCESS_TOKEN=      # token de usuário do sistema do Gerenciador de Negócios (ads_read) — Meta Ads + CQC
WINDSOR_API_KEY=        # opcional: Instagram/GMN/GA4 por cliente e plano B do Meta
CRON_SECRET=            # qualquer texto longo; a Vercel manda no header do cron
SYNC_SECRET=            # qualquer texto longo; usado pelo agendamento do Claude
OS_TELEGRAM_CHAT_ID=    # opcional: chat do Bruno no @brjads_bot para o resumo das 8h
```

## Colocar no ar (ordem importa)

1. **Migrar o banco ANTES do merge** (só adiciona tabelas/colunas, não apaga nada):
   ```bash
   git checkout brj-os && npm ci
   # .env com DATABASE_URL/DIRECT_URL de produção
   node scripts/brj-os/migrate.mjs
   node scripts/brj-os/seed.mjs              # equipe, funções, metas, contas, contas de anúncio, códigos dos clientes
   node scripts/brj-os/import-roteirizacao.mjs   # segmento/cidade/Instagram vindos do BRJ Operacional
   ASANA_TOKEN=... node scripts/brj-os/import-asana.mjs           # simulação
   ASANA_TOKEN=... node scripts/brj-os/import-asana.mjs --gravar  # importa tarefas e leads
   ```
2. Configurar as variáveis acima na Vercel.
3. Merge de `brj-os` na `main` → deploy.
4. Vercel → Domains: adicionar `sistema.brjmidias.com` no mesmo projeto (CNAME `cname.vercel-dns.com`).
   `sistema.` abre o Painel; `aprovacao.` continua abrindo o painel de aprovação.
5. Em `/config`: conferir Funções → pessoas, capacidade de cada um e criar os logins da equipe.
6. Em `/anuncios`: conferir vínculo conta → cliente, marcar a conta da BRJ e informar os conjuntos de dados do CQC.
7. Em cada cliente → Financeiro: registrar o contrato (gera as cobranças) — ou importar do BRJ Financeiro.

## Pendências de migração

- **BRJ Financeiro** (`brj-financeiro.vercel.app`) e **Fila de Edição** (`fila-edicao.vercel.app`): repositórios não estão no GitHub
  `brjmidias-arch`. Com acesso ao código/banco deles, escrever `scripts/brj-os/import-financeiro.mjs` (contratos, cobranças, lançamentos).
- **Editor de roteiros do BRJ Operacional**: continua no app atual nesta fase (o OS já lê os posts pelo sistema de aprovação).

## Regras de negócio implementadas

- Entrega conta para quem era o responsável na hora de concluir (mesmo se o card mudar de dono depois).
- Tarefa-mãe conclui sozinha quando todas as subtarefas terminam; onboarding concluído → cliente vira Ativo + marco na linha do tempo.
- Saúde do cliente (100 = ok): atrasadas, semana seguinte sem post (regra da quinta), anúncios parados, custo por resultado subindo,
  meta de CPL estourada, cobrança atrasada, contrato vencendo em 60 dias, excesso de ajustes do cliente.
- Recorrentes (idempotentes): roteirização até dia 15, aprovação até dia 20, estratégia trimestral, GMN mensal até dia 7,
  relatório de tráfego às sextas, análise semanal às segundas, renovação 60 dias antes do fim, fechamento financeiro até dia 5.
- Sync de anúncios é **somente leitura**: nunca pausa, ativa ou altera campanhas.
