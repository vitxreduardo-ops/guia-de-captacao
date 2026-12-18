# Pendências

Coisas conhecidas que ficaram para depois, com contexto suficiente para
retomar sem reconstruir a investigação. Última revisão: 06/09/2026.

## Tatu Agent (Telegram)

Fase 1 (protocolos de OS) feita na branch `tatu-agent-protocolos`, testada
só no banco local (`scripts/teste-local.sh`) em 16/11/2026.

- [x] **`0112_protocolos.sql` aplicada na produção em 16/11/2026.** 18
      clientes (0001 a 0018) e 80 cards numerados, sem duplicata. Backup das
      duas tabelas antes: `~/Backups/guia-de-captacao/antes-0112-*.sql`.
- [ ] **Cliente "Tatu Estudio Criativo" virou 0017.** O código 0000 é o das
      tarefas internas (card sem cliente). Decidir se os cards do 0017
      deveriam ser internos — protocolo não muda, então só vale pros novos.
- [ ] **Protocolo nos PDFs.** A nota mensal (`/admin/clientes/faturamento/pdf`)
      ainda não mostra o protocolo de cada item. Os itens da nota são cópias
      (`monthly_invoice_items`), e só têm `card_id` — dá pra buscar o
      protocolo pelo card, se ele ainda existir.
- [ ] **Busca no topo do painel.** Hoje a busca por OS é uma aba de Clientes
      e o filtro do quadro também acha por protocolo. Uma caixa global no
      cabeçalho fica para quando o agente estiver de pé.
- [x] **Fase 2 no ar em 16/11/2026.** Bot `@tatuestudio_bot`, grupo Tatu |
      HUB com os 7 tópicos, webhook em sistema.tatuestudio.com.br.
- [ ] **Limpar tabelas que só crescem.** `telegram_processed_updates` (o
      Telegram só reenvia por 24 h) e `agent_conversations` (a memória só lê
      as últimas 2 h): apagar o que tem mais de 2 dias no cron diário.
- [x] **Fase 3 (Agent Core) no ar em 16/11/2026.** `get_task`, `find_tasks`,
      `find_clients`, `create_task`; confirmação por botões.
- [ ] **Fase 4 (operações), branch `tatu-agent-operacoes`.** Novas:
      `save_reference`, `search_reference`, `save_library_link`,
      `search_library`, `update_task`, `get_client`. Testado local com a
      OpenAI real. `update_task` recusa mover para etapa visível ao cliente
      (ele recebe push no celular) ou de pagamento recebido: essas ficam no
      painel. Decidir se o agente deve poder fazê-las com um aviso extra.
- [ ] **Título vazio em referência do YouTube.** `fetchLinkMeta` não traz o
      título de alguns links (o card mostra o endereço). Dá pra usar o oEmbed
      do YouTube (`youtube.com/oembed?url=…&format=json`), que não exige chave.
- [ ] **Referências antigas sem `client_id`.** A 0115 liga só o que bate com o
      nome do cliente sem ambiguidade; o resto fica geral para quem tem acesso
      restrito. Conferir em `/admin/referencias` o que ficou sem cliente.
- [ ] **Execução não é transacional.** `create_task` grava o card, os
      responsáveis, a atividade e a agenda em chamadas separadas (as mesmas
      do painel). Se uma falhar no meio, a ação fica `failed` e a mensagem
      manda conferir no painel. Ficar atômico pede uma função no Postgres.
- [ ] **Fase 5 (agenda e relatórios), só sob demanda.** Feitas:
      `get_agenda` (compromissos do dia/intervalo, só da agenda de quem
      pede), `create_event` (agenda principal, sem convidados, avisa
      conflito de horário) e `get_summary` (atrasadas, prazos da semana,
      follow-ups e pagamentos, respeitando seção e clientes). Falta:
  - [ ] Testar de ponta a ponta com Google real (local não tem OAuth).
  - [ ] `update_event` e `delete_event` (editar/cancelar compromisso).
  - [ ] Evento com convidados (hoje recusado de propósito: o Google manda e-mail).
  - [ ] Horário livre calculado em código (hoje o modelo deduz da lista).
  - [ ] Agenda de outra pessoa da equipe ("o que o Vitor tem amanhã?").
  - [ ] Relatório por cliente/período e por responsável.
  - [ ] Mensagens proativas (resumo diário, aviso de atraso): exige cron da
        Vercel; fica para depois, decisão de só responder quando perguntam.
- [ ] **Fase 6**: permissões avançadas, histórico, automações.

## Minha Agenda

- [ ] **Testar o desfazer com dados reais.** Arrastar um compromisso grava
      direto no Google e o aviso do rodapé oferece "Desfazer"
      (`components/admin/WeekCalendar.tsx`). O caminho de erro e a montagem do
      aviso foram revisados no código, mas o fluxo nunca foi exercido de ponta
      a ponta, porque exige duas escritas reais na agenda conectada. Fazer com
      o usuário acompanhando.

- [ ] **Zerar `backlog_cards.google_event_id` nos dois cards antigos.** Os
      eventos órfãos do modelo de conta única já foram apagados do Google em
      25/08/2026, mas o `UPDATE` que limparia a coluna foi bloqueado pelo
      classificador do modo automático. A coluna é legado e nenhum código a
      lê; ao limpar, remover também do `SELECT` em `fetchCard`
      (`lib/googleCalendar.ts`).

- [ ] **Excluir compromisso não tem desfazer.** O arrasto grava no Google e
      oferece "Desfazer" no rodapé; o excluir só pergunta antes
      (`components/admin/EventDetails.tsx`). Recriar depois de apagado é
      possível — os campos estão todos na tela no momento do clique —, mas o
      evento volta com outro id, e nada que aponte pro id antigo sobrevive.

- [ ] **O excluir nunca foi exercido em evento repetido.** A escolha entre
      "só este dia" e "todos" está no código e segue o mesmo caminho da
      edição, mas o teste de ponta a ponta foi feito só com evento avulso, em
      26/08/2026. Apagar uma série é destrutivo o bastante pra querer o
      usuário junto.

- [ ] **Material do backlog não pode ser apagado pela agenda.** O botão é
      escondido de propósito quando `fromBacklog` — apagar só o evento
      deixaria o card apontando pro vazio. Falta decidir se vale apagar os
      dois de uma vez a partir dali, ou se o backlog continua sendo o único
      lugar.

- [ ] **Estados de carregando por agenda.** Hoje a grade inteira espera a
      agenda mais lenta e mostra um esqueleto só. As cinco chamadas já são
      paralelas, então o ganho seria de percepção, não de tempo: cada agenda
      poderia pintar assim que chega.

- [ ] Projeção de momentum no arrasto — **decidido contra** em 26/08/2026, mas
      registrado aqui para não ser "redescoberto" como falta. Numa grade com
      encaixe de 15 minutos, jogar o compromisso além do ponto solto vira
      surpresa, não fluidez. O assentamento (deslizar até o lugar) esse sim foi
      feito.

## Portal do cliente

- [ ] **Calendário usa a data de entrega como data de postagem.** O
      calendário do portal (`app/cliente/calendario/MonthPlanner.tsx`) põe
      cada card no dia do `post_date`, que no quadro de entregas se chama
      "Data da entrega". Os 20 itens de novembro/2026 da Denize Oliveira foram
      criados com a data de publicação nesse campo, por decisão do Vitor em
      25/10/2026 ("por enquanto"). Para separar: o portal passa a usar a data
      de `ig_publish_at` quando existir, e a entrega volta a ser anterior.

## Repertório

- [ ] **Conferir a primeira coleta real.** O leitor de RSS (`lib/rss.ts`)
      foi testado com recortes no formato WordPress (o do GKPB, Propmark e
      Meio & Mensagem), mas a máquina onde foi escrito não alcançava os
      portais. Depois do deploy: "Atualizar agora" e olhar Repertório >
      Fontes. O TecMundo (`rss.tecmundo.com.br/feed`) bloqueia leitura
      automática no robots.txt; se responder 403, decidir entre apagar a
      fonte ou deixá-la desligada.

- [ ] **Mundo do Marketing sem feed.** O site (Framer) não respondeu em
      `/feed` em 26/10/2026. Sem RSS, a alternativa é a newsletter de
      quarta, fora do sistema. Ler o HTML da página de notícias quebraria a
      cada mudança de layout.

- [ ] **Fontes de fisioterapia.** O tema existe nas sugestões, mas ainda
      não tem fonte. Perguntar ao cliente que portais ele lê.

- [ ] **Busca ignora acento só parcialmente.** É `ilike`: "noticia" não
      acha "notícia". Se incomodar, coluna gerada com `unaccent` e índice
      trigram em `repertorio_noticias`.

- [ ] **Limite de crons da Vercel.** O `vercel.json` agora tem dois crons
      diários (lembretes e Repertório). Conferir se o plano aceita; se não,
      o botão "Atualizar agora" cobre a coleta.

## Prospecção

- [ ] **Lapidar a tabela de contatos.** Clicar num contato abre a ficha
      inteira, que é uma tela gigante — a lista perde o lugar e voltar custa.
      A tabela virou a única visão do funil em 21/09/2026 (a Fila foi
      removida), então o caminho de ida e volta pra ficha passou a ser o
      caminho principal. Decidir se a ficha vira gaveta lateral, se a linha
      expande no lugar, ou se só o essencial abre ali.

- [ ] **Tabelas mortas da unificação dos modelos.** `followup_templates`
      (0056), `outreach_templates` (0058) e a coluna
      `prospect_stages.playbook` (0048) tiveram o conteúdo copiado pra
      `message_templates` pela migration 0061 e não são mais lidos por código
      nenhum. Ficaram de pé de propósito, pra ter volta caso algo tenha ficado
      pra trás. Conferir e derrubar.

## Painel

- [ ] **O link "Minha Agenda" mora dentro do `<summary>`.** No celular, tocar
      nele navega e ao mesmo tempo alterna o `<details>`. Hoje não incomoda
      porque a navegação leva a pessoa embora, mas voltar pelo histórico pode
      trazer o bloco no estado oposto ao que ela deixou.

## Lettering

- [ ] **Compartilhamento nativo não foi testado no iPhone.** O botão só
      aparece onde `navigator.canShare` aceita arquivo, e o navegador embutido
      usado nos testes não aceita — quem confirma é o Safari de verdade.

- [ ] **O envio de fonte pela tela não foi testado ponta a ponta.** A camada
      de dados foi provada contra o banco real (guardar, listar, baixar,
      excluir), mas o formulário em si só dá pra confirmar no navegador de
      verdade — o embutido não monta o arquivo no `FormData`.

- [ ] **Sem modelos de partida.** A tabela já tem `is_template`, mas nada na
      tela cria ou lista modelo. Falta decidir o que entra: começar do vazio
      ainda é o único caminho.

- [ ] **A peça pode passar da borda enquanto o dedo arrasta.** Ao soltar ela
      volta pra dentro do palco, mas durante o gesto sai livre — falta a
      resistência progressiva da borda, que avisa que ali acabou.

- [ ] **O componente do estúdio passou de 2.300 linhas.** Estado, gestos,
      desenho, painéis e exportação no mesmo arquivo. A geometria e o estado já
      saíram pra `lib/`, o que provou que o corte funciona — falta separar
      palco, dock e inspetor.

- [ ] **Interface sem tema escuro.** Vale pro admin inteiro, não só pro
      lettering: hoje tudo é cinza claro fixo. Fazer só nesta tela deixaria o
      painel inconsistente.

- [ ] **A grade não aparece e o encaixe não encaixa.** Os dois interruptores
      existem no menu de ajustes do palco, mas nenhum dos dois muda o que se
      vê. O `Encaixe` claramente não é lido: `comImã`
      (`components/admin/LetteringStudio.tsx`) chama `snap` sempre, sem olhar
      `encaixeRef`, e sem passar o passo da grade — o parâmetro `grade` de
      `snap` (`lib/letteringSnap.ts`) fica no padrão zero, que desliga o
      encaixe na grade. A `Grade` desenha em `pintar` a partir de
      `gradeRef`; falta descobrir por que não sai na tela.

- [ ] **Escolher o peso da fonte.** A camada só guarda a família, e o desenho
      monta `${size}px ${family}` (`lib/letteringDraw.ts`) — sempre no peso
      normal. Falta um campo de peso na camada, o seletor no painel de Texto e
      registrar as variações da família (bold, light) tanto nas fontes do
      sistema quanto nas carregadas de arquivo, que hoje entram uma por
      arquivo.

## Orçamento

- [ ] **Seção de logos dos clientes atendidos.** Uma faixa com as marcas com
      quem já trabalhamos, dentro do orçamento que o cliente vê
      (`app/orcamento/[slug]/page.tsx`). Falta decidir de onde vêm os
      arquivos — lista fixa no projeto ou algo administrável — e se a faixa
      aparece em todo orçamento ou só quando ligada.

## Briefing

- [ ] **Página de briefing pra o cliente responder.** Um formulário aberto,
      fora do `/admin`, que o cliente preenche sozinho por link — e as
      respostas chegam pra gente. Falta decidir as perguntas, onde as
      respostas ficam (tabela nova no Supabase) e como o link é gerado por
      cliente.

## Prioridade

- [x] **Agendamento de post dentro do card (quadro de entregas).** Auditado e
      corrigido em 19/11/2026: sem miniaturas (era um textarea de links),
      sem contagem, links duplicados/quebrados aceitos, formato com
      quantidade errada só falhava no cron (reel/story/foto com 2+ mídias
      publicavam só a primeira; carrossel com 1 estourava na hora de
      publicar), link do Drive colado à mão não era copiado, e o seletor
      guardava a lista de um card ao abrir outro. Carrossel com proporções
      diferentes (2 quadradas e 1 retangular) saía cortado: agora o seletor lê
      a proporção de cada mídia e barra o agendamento (só no navegador; o
      servidor não enxerga as dimensões). Também barra mídia fora da faixa do
      feed (0,80 a 1,91), e a miniatura mostra a proporção real.
- [x] **Experiência do agendamento, feita em 19/11/2026.** O card de entrega
      ganhou duas abas ("Editar entrega" / "Publicar no Instagram"); a aba
      tem formato, mídia, legenda (com contador /2200), capa, tags e o
      agendamento. "Agendar e salvar" exige mídia válida e data futura e já
      salva; o status mostra "publica qua, 26/11 às 10:00 (em 6 dias)".
      PNG/WebP viram JPEG no navegador, envio com % de progresso, miniaturas
      arrastáveis e botões maiores no toque. Falta testar no navegador o
      envio real de arquivo e a conversão de PNG (o banco local não tem
      Storage).

## Qualidade geral

- [ ] **Verificar todos os erros 404 que ainda existem.** Passar por todas as
      rotas do admin, do portal do cliente e das páginas públicas (`/guia`,
      `/orcamento`, `/cliente`) e listar links, imagens e arquivos que
      respondem 404. Anotar aqui cada um com a rota de origem.

- [ ] **Erro de lint pré-existente:** `components/admin/DriveSyncForm.tsx:51`
      chama `setState` dentro de um efeito (`react-hooks/set-state-in-effect`).
      Vem do commit `3d03435`, fora do escopo dos trabalhos recentes.

- [ ] **Warnings de variável não usada:** `TOKEN_ROW_ID` em
      `lib/googleCalendar.ts` e `_password_hash` em `lib/users.ts`.

- [ ] **Tipografia em pixel fora da agenda.** `text-[10px]` e `text-[11px]`
      ainda aparecem em `components/GalleryThumb.tsx`,
      `components/GalleryFolderBrowser.tsx` e outros. Na agenda já viraram
      `rem`, que acompanha a preferência de tamanho de fonte do sistema.

- [ ] **Cobertura de testes.** O Vitest cobre as contas de data
      (`lib/agendaRange.ts`) e o layout da grade (`lib/dayLayout.ts`). Ficaram
      de fora as server actions e o restante do `lib/googleCalendar.ts`, que
      dependem de rede e de Supabase e pediriam dublês.

## Desempenho

- [ ] **Medir em produção.** Todos os números levantados até aqui são de
      `next dev`, que compila por rota e não faz prefetch de `<Link>`. Vale
      repetir a medição em `next build && next start` para saber o número real.

## Segurança

Auditoria de 04/10/2026 (branch `seguranca-auditoria`): guard em toda server
action do admin (`requireTeam` em `lib/session.ts`), rate limit no Postgres
(`lib/rateLimit.ts`, migration `0077`) e `next` do login restrito a caminho
interno. O que ficou:

- [ ] **Toggles do guia público não amarram o `id` ao `slug`.**
      `app/guia/[slug]/actions.ts` recebe o `slug` só para o `revalidatePath`;
      quem tiver o link de um guia e o UUID de uma cena de outro guia consegue
      marcar a cena alheia. Risco baixo (UUID não se chuta), mas o conserto é
      filtrar pelo guia do slug em `lib/guides.ts`.

- [ ] **Testar o limite do briefing, do contrato e do convite pela tela.** A
      função do banco e o limite do login foram testados de verdade; os
      outros três usam o mesmo `rateLimit()`, mas exercê-los cria briefing
      real (com WhatsApp) e mexe em contrato/convite de produção.

- **Decidido não fazer: renomear `ADMIN_PASSWORD`.** Hoje ela só serve de
  chave HMAC do cookie de sessão (as senhas são por usuário). O nome engana,
  mas trocar exige mexer na Vercel ao mesmo tempo do deploy e desloga todo
  mundo. Se um dia for trocar a chave de qualquer forma, aproveitar para
  renomear para `SESSION_SECRET`.

## Proposta Standbyte (/orcamento/standbyte): decisões em aberto

Texto da página sem os marcadores [CONFIRMAR]/[DEFINIR]. Valores que vieram
com marca e ficaram no texto: confirmar.

- Horas por diária (hoje sem número) e duração máxima do vídeo (hoje sem número).
- Cronograma de storys entra no pacote 01? (hoje só 02 e 03).
- Organização do perfil: cortesia só no 1º mês? (hoje em todos os pacotes).
- Outdoor R$ 350 por arte: estimativa, confirmar (mantido no texto).
- Card de funcionário: preço anual a definir (hoje "A definir").
- Pagamento 50/50 (aprovação e entrega), dia 10 da mensalidade, multa de rescisão, reajuste IPCA, cancelamento de 100% no dia: confirmar (mantidos no texto).
- Faixa de 1 a 2 dias de antecedência para captação: não coberta, fora do texto.
- Produção de stories: módulo opcional sem preço, a confirmar (linha mantida sem menção a módulo).
- Avulsos fora do texto por decisão em aberto: cobertura de evento, diagnóstico e desconto de 10% para cliente recorrente.
- Pacotes 01 e 02 se chamam "PRO" no banco: renomear um deles.

## Métricas do Instagram (aba Entregas → Métricas)
- [x] Migration `0132_instagram_metricas.sql` já rodou em produção (17/12/2026).
- [ ] Cada cliente já conectado precisa reautorizar (nova permissão `instagram_business_manage_insights`); botão "Copiar link de reconexão" na aba.
- [ ] Meta pode exigir App Review dessa permissão; até lá só contas de testadores funcionam.
- [ ] Conferir com uma conta real os nomes das métricas da API (`reach, views, total_interactions, profile_views`); nada foi testado contra a Meta.
