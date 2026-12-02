# SpecLens

SpecLens audita uma URL em dois viewports e conecta achados de acessibilidade, desempenho e layout à captura da página. Abra um pino para inspecionar a evidência e copiar a correção sugerida, um comentário de review ou um prompt SDD.

Projeto de portfólio de Lucas Melo. O SpecLens observa a interface em runtime e complementa a análise estática do LintFixer.

## Rodar localmente

Com Docker e Compose:

~~~sh
docker compose up --build
~~~

Abra [SpecLens](http://localhost:3000). O Compose sobe PostgreSQL, aplica a migração, coleta as três demonstrações e inicia a web quando a API está saudável.

Com Node 22 e pnpm:

~~~sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm build
pnpm --filter @speclens/api seed
pnpm --filter @speclens/api start
~~~

Em outro terminal:

~~~sh
pnpm --filter @speclens/web start --hostname 127.0.0.1
~~~

O modo local usa um banco PGlite persistido e arquivos WebP em `apps/api/.speclens`. Para PostgreSQL via TCP, passe `DATABASE_URL` ao processo da API. As variáveis disponíveis estão em [.env.example](.env.example). Os comandos recebem as variáveis exportadas pelo shell.

## Demonstrações

| Página própria | Evidência disponível |
| --- | --- |
| Forma Objetos | Contraste insuficiente, imagem sem dimensões e overflow mobile |
| Vetor | Alvos pequenos, nomes ausentes e tabela mais larga que a viewport |
| Caderno Norte | JPEG pesado, estrutura de headings e metadados |

`seed` visita as três fixtures com Chromium e grava os mesmos dados usados pelos relatórios públicos. Depois da coleta, abrir uma demonstração recupera seu relatório em cache e pode usar o prefetch da web.

## CLI

Com o workspace compilado:

~~~sh
pnpm speclens https://example.com
pnpm speclens http://localhost:5173 --allow-local --min-score 85 --format json
pnpm speclens https://example.com --format html > report.html
~~~

O executável também está em `packages/cli/dist/speclens.js`. Para testar a instalação a partir do tarball:

~~~sh
pnpm --filter @speclens/cli pack --pack-destination .
npx --package ./speclens-cli-0.1.0.tgz speclens https://example.com --format md
~~~

O nome público `speclens` no npm pertence a outro projeto. Este monorepo reserva o nome interno `@speclens/cli` e mantém o binário `speclens`. O CLI usa Chromium instalado previamente e retorna `1` se a nota ficar abaixo de `--min-score` ou `2` quando a auditoria não conclui. `--allow-local` vale apenas para o CLI executado por você.

## Como funciona

~~~mermaid
flowchart LR
    Web["Next.js · scanner e relatório"] -->|"POST URL / GET SSE"| API["Fastify · fila e limite"]
    API -->|"Contexto por viewport"| PW["Chromium · axe-core e geometria"]
    PW -->|"HTTP e CONNECT"| Proxy["Proxy egress · validação DNS e IP fixado"]
    Proxy --> Site["Página auditada"]
    API --> PG["PostgreSQL · sites, auditorias e achados"]
    API --> Storage["WebP · bucket S3 ou arquivos locais"]
    CLI["CLI local"] -->|"Mesmo núcleo e worker"| PW
~~~

O worker executa em um processo de longa duração e reaproveita o Chromium. Cada viewport recebe seu próprio BrowserContext, fechado após a coleta. No deploy, a web fica separada do container de Chromium, que possui limites adequados para navegação e screenshot.

A API valida a URL, resolve todos os IPs na admissão e repete a política no transporte de cada destino. O proxy vincula a resolução aprovada ao socket HTTP/CONNECT. O contexto desabilita service workers, QUIC, bypass de loopback e WebSockets. A fila capta até dois trabalhos simultâneos e vinte em espera. O stream envia etapas reais, heartbeat e replay breve, e o worker recebe cancelamento quando a conexão é encerrada.

O patch usa evidência e regras TypeScript determinísticas. O ajuste de contraste busca a cor sRGB mais próxima pela distância RGB que atinge a razão aplicável sobre o fundo conhecido. A interface exibe seletores, snippets e diffs como texto.

A nota geral pondera acessibilidade (30%), vitals (25%), layout (20%), recursos (15%) e estrutura (10%). Cada pilar usa a nota do pior viewport, com impacto por gravidade e deduplicação por fingerprint. O histórico usa a mesma URL normalizada e classifica achados novos, resolvidos e persistentes.

Os vitals são dados **de laboratório** produzidos por uma sessão de Chromium. O relatório mede LCP, CLS, FCP e TTFB na janela descrita na interface. A auditoria automatizada de acessibilidade indica achados cobertos pelas regras e sinaliza casos que exigem revisão humana. [Web Vitals](https://web.dev/articles/vitals) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Implantação

- Web no Vercel, com `SPECLENS_API_URL` e `NEXT_PUBLIC_SITE_URL`.
- API em container dedicado. Execute `seed` com as fixtures disponíveis, encerre o seed e inicie o serviço com `start`. A imagem executa como `pwuser`. Configure o perfil seccomp e o isolamento de rede/egress no host.
- PostgreSQL gerenciado para dados. O bucket compatível com S3 guarda WebPs. O deployment precisa de segredos próprios para banco e armazenamento, configurados por variáveis de ambiente.
- Configure `TRUSTED_PROXY_CIDRS` apenas com a rede do proxy de confiança quando ele for responsável por informar o IP do cliente. Hostname, TLS, rota de saúde, heartbeat e link compartilhado integram a verificação do deploy.
- O arquivo em `infra/playwright-seccomp.json` vem do projeto Playwright. [Orientações do Playwright para containers](https://playwright.dev/docs/docker)

## Verificar

~~~sh
pnpm check:secrets
pnpm build
pnpm typecheck
pnpm lint
pnpm test:unit
pnpm test:integration
pnpm test:e2e
~~~

Os testes de integração usam PostgreSQL via PGlite e Chromium real nas fixtures. O fluxo de E2E passa pela web, pela API e pelo worker. O workflow está em [.github/workflows/ci.yml](.github/workflows/ci.yml). As verificações locais estão no [relatório de QA](qa/RELATORIO-QA.md).

## Roadmap v2

- Contas de usuário, planos e multi-tenant.
- Auditoria recursiva de rotas.
- Monitoramento agendado e alertas por webhook.
- Geração opcional de patches no CLI com chave do usuário.
