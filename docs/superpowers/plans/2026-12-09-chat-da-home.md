# Chat da home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Caixa de chat na home do painel que cria entregas por frase, pergunta o que falta (cliente, prazo, "incluso no mensal ou com custo?") e só grava depois de Confirmar.

**Architecture:** Reusa `runAgent` e `AGENT_TOOLS` (independentes de canal). O chat tem tabelas próprias (`panel_pending_actions`, `panel_conversations`) e permissões do painel (usuário logado), sem tocar em nada do Telegram. Duas server actions (`sendChatMessage`, `resolveChatAction`) alimentam um componente cliente.

**Tech Stack:** Next.js (versão com mudanças: ler `node_modules/next/dist/docs/` antes de escrever action/componente), Supabase (service client), vitest (`npm test`), Responses API via `callResponses`.

**Spec:** `docs/superpowers/specs/2026-12-09-chat-da-home-design.md`

## Global Constraints

- Telegram intocado: não editar `lib/telegram/*`, `lib/agent/confirmation.ts`, `lib/agent/memory.ts`, migration `0115` nem `0114`.
- Dois quadros separados: cliente só em `board: "entregas"`; Backlog (`instagram`) não aceita cliente, contrato nem valor.
- Cartão: `contract_type` ∈ `mensal` | `freela`; `unit_price_cents` em centavos; `quantity` = 1. Mensal = sem valor. Freela = valor obrigatório (> 0).
- Janela de conversa 2 h, máx. 12 mensagens, texto até 4000 caracteres (como `lib/agent/memory.ts`). Prévia vale `TELEGRAM_ACTION_TTL_MINUTES` (padrão 15).
- Migration `0129` roda só no banco de teste (`.env.teste`); produção só com ordem do Vitor. Trabalhar em branch; **não commitar** até o Vitor dizer que a tela está 100% (os passos "Commit" abaixo valem só depois dessa ordem; antes, deixar no working tree).
- Layout estável: o chat tem moldura de altura fixa; nada muda de tamanho/posição ao responder ou escolher opção. Medir em mobile, tablet e desktop.
- Textos em português do Brasil, curtos.

## Review Focus

- Valor digitado como "R$ 1.200,50", "500" ou "500,00": vira centavos certos (`parseBRLToCents`); "0" ou negativo é recusado.
- Pessoa de escopo restrito pede entrega de cliente fora do escopo: erro de permissão, nada gravado.
- Usuário `client` (portal) tenta chamar as actions: recusado.
- Duplo clique em Confirmar, ou Confirmar depois de expirar: executa uma vez / "expirou, nada alterado".
- Confirmar com id de ação de outra pessoa: recusado, ação continua aberta para quem pediu.
- Mensagem vazia ou só espaços, ou acima de 4000 caracteres: não chama o modelo.
- Falha da OpenAI (sem chave, 500): mensagem amigável no chat, sem derrubar a home.

---

### Task 1: `create_task` com contrato e valor

**Files:**
- Modify: `lib/agent/tools/tasks.ts` (schema, `prepare`, `execute`, tipo `CreateTaskParams`, nota da atividade)
- Modify: `lib/agent/core.ts` (`instructions`: regra de perguntar contrato/valor)
- Test: `tests/agentTools.test.ts`

**Interfaces:**
- Produces: `export function resolveContract(board: BacklogBoardKind, contract: string | null, price: unknown): { contract_type: "mensal" | "freela" | null; unit_price_cents: number | null }` em `lib/agent/tools/tasks.ts`. Lança `ToolInputError` com a pergunta a fazer.
- Produces: `CreateTaskParams` ganha `contract_type: "mensal" | "freela" | null` e `unit_price_cents: number | null`.
- Consumes: `parseBRLToCents(value: unknown): number` de `lib/billingTypes.ts`; `createBacklogCard(columnId, fields)` aceita `contract_type`, `unit_price_cents`, `quantity`.

- [ ] **Step 1: Escrever os testes de `resolveContract`** em `tests/agentTools.test.ts`:
  - `("entregas","mensal",null)` → `{contract_type:"mensal", unit_price_cents:null}`
  - `("entregas","freela","R$ 1.200,50")` → `{freela, 120050}`; `("entregas","freela",500)` → `{freela, 50000}`
  - `("entregas",null,null)` lança `ToolInputError` com texto contendo "incluso no mensal"
  - `("entregas","freela",null)` e `("entregas","freela","0")` lançam `ToolInputError` pedindo o valor
  - `("entregas","mensal","500")` lança `ToolInputError` ("mensal não leva valor")
  - `("instagram",null,null)` → `{null, null}`; `("instagram","freela","500")` lança `ToolInputError`
- [ ] **Step 2:** `npx vitest run tests/agentTools.test.ts` — Esperado: FAIL (`resolveContract` não existe).
- [ ] **Step 3: Implementar `resolveContract`** com as regras acima. Valor: aceitar número (reais) ou texto; usar `parseBRLToCents`; resultado ≤ 0 é inválido.
- [ ] **Step 4: Ligar em `create_task`:** schema ganha `contract: { type: ["string","null"], enum: ["mensal","freela",null] }` e `price: { type: ["string","number","null"], description: "Valor em reais; só para contract freela." }` (ambos em `required`, modo strict). `prepare` chama `resolveContract` e guarda no `params`; a prévia ganha a linha `Contrato: Incluso no mensal` ou `Contrato: Com custo — R$ X` (use `formatBRL`). `execute` repassa `contract_type`, `unit_price_cents`, `quantity: 1` a `createBacklogCard`. A mensagem da atividade passa de "Criada pelo Tatu Agent (Telegram)" para "Criada pelo Tatu Agent".
- [ ] **Step 5: `instructions` em `core.ts`:** acrescentar linha: entrega de cliente precisa de contrato; se a pessoa não disser, pergunte "Incluso no mensal ou vai ter custo?"; se tem custo e não disse o valor, pergunte o valor; nunca invente valor. Atualizar a última regra ("pelo Telegram") para "por aqui".
- [ ] **Step 6:** `npm test` — Esperado: tudo PASS, incluindo `agentCore.test.ts` e os testes do Telegram.
- [ ] **Step 7: Commit** (só após ordem do Vitor): `git add lib/agent tests && git commit -m "Tatu Agent: contrato e valor na criação de entrega"`

### Task 2: Migration das tabelas do painel

**Files:**
- Create: `supabase/migrations/0129_panel_chat.sql`

**Interfaces:**
- Produces: `panel_conversations(id, user_id → users, role 'user'|'assistant', content, created_at)` com índice `(user_id, created_at desc)`.
- Produces: `panel_pending_actions(id, user_id → users, operation, params jsonb, summary, status ∈ pending|executing|done|failed|cancelled|expired, idempotency_key unique, result, created_at, expires_at, finished_at)` com índice `(user_id, created_at desc)`.
- Ambas com RLS ligada e sem policy (acesso só pelo service client), como `0114`. Auditoria reaproveita `agent_audit_log` com `source = 'painel'`.

- [ ] **Step 1:** Escrever a migration copiando o estilo de `0114_agent_core.sql` (comentários em português, `create table if not exists`).
- [ ] **Step 2:** Aplicar **só no banco de teste** (ver memória "Migrations no Supabase de produção" e `.env.teste`) e conferir com `\d panel_pending_actions` que as colunas e a RLS existem.
- [ ] **Step 3: Commit** (após ordem): `git add supabase/migrations/0129_panel_chat.sql`

### Task 3: Núcleo do chat do painel

**Files:**
- Create: `lib/agent/panelChat.ts`
- Test: `tests/panelChat.test.ts`

**Interfaces:**
- Consumes: `runAgent`, `AGENT_TOOLS`, `toolByName`, `callResponses`, `PermissionError`, `ToolInputError`, `todayKey` (como em `lib/telegram/deps.ts`).
- Produces (todas `server-only`):
  - `panelActor(userId: string): Promise<TelegramActor | null>` — lê `users` (role, allowed_sections, allowed_client_ids); `null` se não existe ou `role === "client"`.
  - `export type ChatTurn = { kind: "reply"; text: string } | { kind: "confirm"; actionId: string; summary: string }`
  - `chatSend(actor: TelegramActor, text: string): Promise<ChatTurn>` — valida texto (trim, 1–4000), carrega histórico da janela, chama `runAgent` com `where: "chat da home do painel"`, grava o turno em `panel_conversations`; se for `confirm`, cria ação pendente (idempotency_key = `${userId}:${hash(text+minuto)}`) e grava `[Prévia enviada, aguardando Confirmar]\n<resumo>`.
  - `chatResolve(actor: TelegramActor, actionId: string, decision: "confirm" | "cancel"): Promise<{ text: string; closed: boolean }>` — `update ... where status='pending' and user_id = actor.userId and expires_at > now()` como trava; permissão relida via `panelActor`; executa `tool.execute(actor, params)`; grava `agent_audit_log` com `source: 'painel'`; trata expirada, já resolvida e de outra pessoa com as mesmas mensagens de `lib/agent/confirmation.ts`.
  - `chatHistory(actor: TelegramActor): Promise<{ role: "user" | "assistant"; content: string }[]>` para pintar a conversa ao abrir a home.
- Parte pura exportada e testável: `cleanChatText(text: string): string | null` (trim; `null` se vazio; corta em 4000).

- [ ] **Step 1: Testes** em `tests/panelChat.test.ts`: `cleanChatText("  oi ")==="oi"`, `cleanChatText("   ")===null`, `cleanChatText("a".repeat(5000)).length===4000`.
- [ ] **Step 2:** `npx vitest run tests/panelChat.test.ts` — FAIL.
- [ ] **Step 3:** Implementar `lib/agent/panelChat.ts` conforme as interfaces. Espelhar a lógica de `confirmation.ts`/`memory.ts` (não importar nem alterar esses arquivos). Erros de OpenAI viram `{ kind: "reply", text: "Não consegui falar com a IA agora. Tente de novo em instantes." }` com `console.error`.
- [ ] **Step 4:** `npx vitest run` — PASS. `npx tsc --noEmit` — sem erros.
- [ ] **Step 5: Commit** (após ordem).

### Task 4: Server actions do chat

**Files:**
- Create: `app/admin/chatActions.ts` (`"use server"`)

**Interfaces:**
- Consumes: `requireTeam()` de `lib/session.ts` (barra quem não é da equipe), `panelActor`, `chatSend`, `chatResolve`, `chatHistory`, `ChatTurn`.
- Produces: `sendChatMessage(text: string): Promise<ChatTurn>`, `resolveChatAction(actionId: string, decision: "confirm" | "cancel"): Promise<{ text: string; closed: boolean }>`, `loadChatHistory(): Promise<{ role: "user" | "assistant"; content: string }[]>`. Todas: `requireTeam()` → `panelActor(session.userId)` → se `null`, lançar erro "Sem acesso."; rate limit simples reaproveitando o padrão de `deps.rateLimit` se já houver helper reutilizável (30 mensagens/min por usuário); senão omitir.

- [ ] **Step 1:** Escrever as três actions. Ler `node_modules/next/dist/docs/` sobre server actions desta versão antes.
- [ ] **Step 2:** `npx tsc --noEmit` e `npm run lint` — sem erros novos.
- [ ] **Step 3: Commit** (após ordem).

### Task 5: Componente de chat na home

**Files:**
- Create: `components/admin/HomeChat.tsx` (client component)
- Modify: `app/admin/page.tsx` (montar abaixo do resumo; passar histórico inicial buscado no servidor)

**Interfaces:**
- Consumes: `sendChatMessage`, `resolveChatAction`, `loadChatHistory`.
- Produces: `<HomeChat initialHistory={…} />`.

- [ ] **Step 1:** Ler os componentes vizinhos da home (`PainelHoje`, `DailyTodoList`) e copiar o padrão de cartão, tipografia e cores; invocar a skill `impeccable` ou `design-taste-frontend` só se precisar de decisão visual.
- [ ] **Step 2:** Implementar: moldura de altura fixa com rolagem interna; mensagens do usuário e do agente; campo + botão Enviar (Enter envia, Shift+Enter quebra linha); estado "pensando…" que não altera o tamanho da moldura; cartão de prévia (`ChatTurn.kind === "confirm"`) com botões CONFIRMAR e CANCELAR que chamam `resolveChatAction` e substituem o cartão pelo resultado na mesma posição; desabilitar botões durante a chamada (evita duplo clique); mensagem de erro amigável se a action falhar; foco volta ao campo.
- [ ] **Step 3: Verificar no navegador** (`preview_start`, depois `npm run dev:teste` se o banco de teste for necessário): enviar "entrega do cliente <um cliente real do teste> até sexta" → o chat pergunta contrato → responder "incluso no mensal" → prévia → Confirmar → card aparece em `/admin/entregas` com tag Mensal. Repetir com "tem custo, 500" → card Freela com R$ 500,00. Testar Cancelar e Confirmar duas vezes.
- [ ] **Step 4:** Medir com `resize_window` em mobile (375), tablet (768) e desktop: a moldura não muda de tamanho ao responder nem ao aparecer a prévia; sem corte de texto. Screenshot de cada.
- [ ] **Step 5:** Conferir que `/admin/backlog` não mudou e que o Telegram continua igual (`npm test` inteiro PASS).
- [ ] **Step 6: Commit** (após ordem do Vitor).
