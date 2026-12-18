# Métricas do Instagram dos clientes — desenho

Data: 2026-12-17. Status: aprovado pelo Vitor na conversa; falta plano de implementação.

## Intenção

Mostrar o resultado do Instagram de cada cliente da Tatu Estúdio Criativo e acompanhar o crescimento ao longo do tempo. O Vitor usa a aba para decidir e para **mostrar resultado ao cliente**, por um link só de leitura. Sem o link, a aba não cumpre o objetivo.

## Objetivos

- Aba nova em Clientes, com as métricas de uma conta conectada por vez.
- Gráfico de crescimento de seguidores com história própria (a API só informa o valor atual).
- Link por cliente, só leitura, sem login, que mostra a mesma tela.
- Reaproveitar a conexão existente (`instagram_accounts`, Instagram Login em `graph.instagram.com`).

## Fora do escopo

- Instagram da própria Tatu (não está em `instagram_accounts`; o Backlog é outro quadro e não muda).
- Concorrentes, métricas por Story, exportar PDF, login do cliente na Área do cliente.
- Recuperar história anterior à ativação. O gráfico começa no dia em que a gravação ligar.

## Anti-objetivos

- Nada de cliente aparece no Backlog da Tatu; ao terminar, conferir que o quadro `instagram` não mudou.
- O link público nunca mostra dado do painel (contratos, cobranças, outros clientes) nem o token.
- Nada muda de tamanho ou posição ao trocar de período ou de conta. Moldura fixa, medir em 3 tamanhos.
- Não editar nem restaurar a migration 0115.

## Restrições

- Next.js desta versão tem mudanças de API: ler `node_modules/next/dist/docs/` antes de escrever rota, página ou cache.
- Escopo atual do login: `instagram_business_basic,instagram_business_content_publish`. Insights exigem `instagram_business_manage_insights`. Tokens existentes não servem; cada cliente reconecta.
- Se a Meta exigir App Review dessa permissão, só contas de testadores funcionam até aprovar. Risco externo, fora do código.
- Não commitar até o Vitor dizer que a tela está 100%. Trabalhar em branch própria, nunca direto na main.
- Migration nova (número livre, depois da 0128); rodar em produção só com autorização, conforme a memória do projeto.

## Abordagem

Considerado: ler tudo ao vivo a cada visita. Descartado: não dá gráfico de crescimento, e o link do cliente ficaria sem história. Escolhido: fotos diárias gravadas por cron + leitura ao vivo do que a API devolve para qualquer período.

## Desenho

**Permissão.** Acrescentar `instagram_business_manage_insights` em `SCOPES` (`lib/instagram.ts`). Conta conectada sem a permissão aparece com o aviso "reconectar para liberar métricas"; o botão usa o link de convite existente (`createInstagramInviteToken`). Como saber se o token tem a permissão: guardar os escopos concedidos na conta, ou tratar o erro de permissão da API como sinal. Escolha do construtor.

**Banco.** Tabela de fotos diárias, uma linha por conta e dia: `client_id`, `day` (chave composta), seguidores, número de posts, alcance, visualizações, interações, visitas ao perfil. Mais um segredo por cliente para o link (ver abaixo). RLS ligado, como em `instagram_accounts`.

**Cron.** O `/api/cron/instagram` roda a cada ~10 min, então a gravação precisa ser idempotente por (conta, dia): grava só se a foto do dia ainda não existe. Falha em uma conta não derruba as outras nem o publicador de posts.

**Aba (painel).** Seletor de conta, filtro de 7/30/90 dias. Cartões com número e variação contra o período anterior de mesmo tamanho, gráfico de seguidores (das fotos) e melhores posts (ao vivo, por interações). Estados: sem permissão, sem fotos ainda ("começa hoje"), erro da API.

**Link do cliente.** Mesma tela em modo leitura. Hoje o convite usa HMAC do id do cliente, determinístico. Para o link poder ser invalidado, o token precisa incluir um valor que o Vitor consiga trocar ("gerar novo link"): guardar um `metricas_secret` por cliente e assinar com ele. O token nunca expõe o `access_token`; a página busca os dados no servidor.

## Deixado ao construtor

Nomes de tabela, colunas e rotas; biblioteca de gráfico (preferir a que o projeto já usa, senão SVG simples); quais métricas exatas a versão atual da API (`v26.0`) aceita para contas pequenas; textos e visual, seguindo o processo de UI do projeto (pensar, ler as leis de UX, diagramar, só então implementar).
