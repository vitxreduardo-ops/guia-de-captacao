# Chat da home (mini assistente no painel)

## Por quê
Criar uma entrega pelo quadro leva mais tempo que mandar uma mensagem. O Telegram já faz isso; o Vitor quer o mesmo dentro da home do sistema, sem abrir o quadro nem preencher o formulário.

## Objetivos
- Caixa de chat na home (`app/admin/page.tsx`) que usa o agente (`runAgent`) e as ferramentas de consulta/criação, com permissões próprias do painel (independentes do Telegram).
- Criar entrega por frase ("entrega do cliente X até sexta"). O chat pergunta só o que faltar: cliente, prazo, e "incluso no mensal ou tem custo?" (se tem custo, o valor).
- Prévia com Confirmar/Cancelar dentro do chat; nada grava antes do Confirmar.

## Não objetivos
- Nada de Telegram muda (bot, tabelas e migration 0115 intocados).
- Sem voz, anexos, nem histórico longo (janela de 2 h, como no Telegram).
- Sem coluna nova em `backlog_cards`.

## Anti-objetivos
- Misturar os dois quadros: Backlog (Instagram da Tatu) e Entregas (clientes) continuam separados. Cliente só no quadro de entregas.
- Gravar sem prévia, ou o chat dar à pessoa mais acesso que o painel já dá a ela.

## Restrições
- O card já guarda `contract_type` (`mensal` | `freela`), `unit_price_cents`, `quantity`. Mensal = incluso, sem valor. Freela = com custo, valor obrigatório.
- Next.js desta versão tem mudanças: ler `node_modules/next/dist/docs/` antes de escrever rota/ação.
- Migration nova só no banco de teste primeiro; produção só com ordem do Vitor. Não commitar até ele dizer que está pronto. Trabalhar em branch.

## Abordagens
1. Reaproveitar `telegram_pending_actions` com canal "painel": menos código, mas a tabela é amarrada a `telegram_user_id`/`chat_id` e mexeria em algo em produção.
2. **Tabela própria do painel (escolhida pelo Vitor):** `panel_pending_actions` e `panel_conversations`, copiando o desenho da trava, validade e auditoria. Duplica um pouco, não toca no Telegram.

## Desenho
- Migration: `panel_pending_actions` (user_id, operation, params, summary, status, expires_at, idempotency_key) e `panel_conversations` (user_id, role, content, created_at). RLS ligada, acesso só pelo servidor.
- Núcleo: `confirmation.ts` e `memory.ts` hoje fixam Telegram. Extrair o que é comum (trava `update ... where status='pending'`, auditoria) para funções que recebem a tabela/chave, ou escrever versão do painel ao lado. Decisão do construtor, desde que o Telegram siga idêntico e os testes dele passem.
- Ações de servidor: `sendChatMessage(text)` → `runAgent` com `actor` montado da sessão do painel; devolve `reply` ou `confirm` (cria a ação pendente e devolve id + resumo). `resolveChatAction(id, decision)` confirma/cancela pelo mesmo caminho de execução (`tool.execute` com permissão relida).
- `create_task`: novos campos `contract` (`mensal`|`freela`|null) e `price` (reais, null). Regras: entregas sem `contract` → perguntar; `freela` sem valor → perguntar; `mensal` com valor → recusar. Prévia mostra "Contrato: Incluso no mensal" ou "Com custo: R$ X". `execute` grava `contract_type`, `unit_price_cents`, `quantity=1`. Instrução do agente ganha a regra de perguntar.
- UI: componente de chat na home, abaixo do resumo; mensagens, cartão de prévia com Confirmar/Cancelar, estado de carregando. Layout com moldura fixa (nada muda de tamanho ao responder). Medir nos 3 tamanhos.
- Permissões do painel, não do Telegram: quem está logado vale pelo que o painel já decide para ele (seção liberada em `/admin/...`, escopo de cliente de `getCurrentClientScope`). O chat não herda nem depende de vínculo, regra ou tabela do Telegram. Como as ferramentas hoje recebem um `TelegramActor`, o construtor monta um ator equivalente a partir da sessão do painel; se a regra do painel e a do Telegram divergirem no futuro, cada uma muda sozinha.

## Fica pro construtor
Nome exato dos arquivos, forma de extrair o comum, texto das perguntas, visual do chat dentro do padrão do painel.
