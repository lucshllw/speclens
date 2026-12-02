# QA local · SpecLens

02/12/2026 · Build de produção Next.js em Windows local, API Fastify, Chromium e PostgreSQL via PGlite. As medições abaixo usam fixtures próprias ou o aplicativo em loopback.

## Funcionalidade e acessibilidade

| Verificação | Resultado |
| --- | --- |
| Scanner no primeiro viewport | Campo, CTA, três demos e CLI visíveis em 1366 × 650 e 390 × 844 |
| Responsividade | 0 px de overflow na landing e no relatório em 390, 768, 1366, 1440 e 1920 px |
| Axe | Zero violações críticas ou sérias na landing e no relatório, dark/light, desktop/mobile |
| Teclado e reduced motion | Enter abre o inspector, Esc fecha e devolve foco, setas percorrem a captura e reset imediato com reduced motion |
| Console | Zero erros no fluxo responsivo medido |
| Auditoria real | Oito eventos SSE, pino alinhado com a geometria da captura, dois WebPs, cache e link de relatório |
| Inspector e histórico | Cópia de Patch, Review PR e Prompt SDD. Delta positivo após corrigir a mesma fixture |
| Compartilhamento | URL do relatório e imagem PNG OpenGraph verificados por HTTP no ambiente local |

O teste de alinhamento compara as coordenadas da anotação renderizada com o bounding box medido pelo Chromium. O teste de regressão corrige contraste e overflow mantendo a mesma URL. As páginas de teste usam o worker e a persistência reais.

## Lighthouse na landing

Medianas de três navegações por perfil em `http://127.0.0.1:3000/`. Chrome for Testing 156.0.8078.4, Lighthouse 13.6.0. Estes resultados são sintéticos e locais.

| Perfil | Performance | Acessibilidade | Boas práticas | SEO | LCP | FCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mobile | 99 | 100 | 100 | 100 | 760 ms | 760 ms | 0 | 106 ms |
| Desktop | 100 | 100 | 100 | 100 | 208 ms | 208 ms | 0 | 0 ms |

A navegação Lighthouse não mede INP de campo. A auditoria do SpecLens e as medições acima têm escopos e condições próprios.

## Revisão visual e motion

Flash comparou as pranchas aprovadas com o build em 1366, 1440 e 390 px. O resultado manteve as larguras 242 / 792 / 326 px na mesa 1440 e as ações do scanner dentro do primeiro viewport. O inspector mobile usa 695 px para acomodar o conteúdo real. No desktop, o diff fica numa região rolável e alcançável por teclado. [Parecer visual com evidências](evidencias-visuais/parecer-flash.md)

Em Chromium headless, a troca de viewports no workbench em 1440 × 900 registrou mediana de **59,9 fps** e 0 tarefas acima de 50 ms na amostra de 2,4 s. A heap JavaScript variou 9,5% após 120 s e novas trocas, com coleta de lixo antes de cada leitura. A navegação em Safari e em dispositivos físicos aguarda verificação.

## Segurança

- O proxy egress fixa o socket no IP validado. Os controles locais confirmam bloqueio de destinos internos e DNS inexistente, validação de redirecionamento, limite de recursos e cancelamento.
- A captura usa um recorte explícito no Chromium. Alterações de largura ou altura entre coleta e captura encerram a execução com erro tipado. O limite de área vale antes da rasterização.
- Snippets e diffs entram como texto no relatório e recebem escape na saída HTML do CLI. A coleta reduz URLs e credenciais rotuladas em mensagens de runtime.
- Varredura local de padrões de credenciais sem ocorrências. Auditoria do registro para dependências de produção sem vulnerabilidades conhecidas na data da consulta.

## Suítes

Node 22.23.5 passou **142 testes Vitest** em seis suítes e **5 testes Playwright** ponta a ponta. Build, typecheck, lint, validação do Compose por schema e a instalação local do tarball do CLI foram conferidos.

## Implantação

Docker Compose passou no schema oficial. O ambiente Windows usado não tem Docker nem WSL, então o container, o PostgreSQL via TCP e o storage de produção aguardam verificação no ambiente de implantação. O workflow do GitHub Actions foi criado. Os comandos equivalentes foram executados localmente.

**Estado:** MVP verificado localmente. Publicação, verificação ao vivo e kit de lançamento aguardam a autorização explícita prevista no briefing.
