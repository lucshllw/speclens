# SpecLens · Parecer visual do LOCK 06

Revisão de Flash em 02/12/2026, Windows local, Chromium headless 156 via Playwright 1.64.1. O build de produção foi servido em http://127.0.0.1:3000 e a demonstração real em /report/demo-ecommerce. Viewports CSS 1366×650, 1440×900 e 390×844, DPR 2, zoom padrão. Asta confirmou o build estável antes da coleta.

Parecer técnico visual favorável nos estados observados. A composição mantém a direção aprovada, com scanner dominante e a relação rail, canvas e inspector. A revisão humana de Lucas foi registrada sobre a proposta do LOCK 01. Este parecer corresponde à execução local atual.

## Comparação com a proposta aprovada

As fontes são DESIGN.md e os PNGs originais em design/lock-01. Esses arquivos permaneceram íntegros durante a observação. A página capturada agora vem da fixture real, possui proporções e conteúdo próprios e produz onze achados. Escores, metadados e diff refletem essa execução. O gráfico de exemplo do mockup deu lugar ao estado de primeira execução, conforme os dados disponíveis.

| Área | Referência | Observado no build | Evidência |
| --- | --- | --- | --- |
| Scanner desktop | Margem 108 px, comando a partir de y342, CLI no primeiro viewport | Margem 108 px, form y346, CLI termina y648 em altura 650 | scanner-1366-actual.png, observacoes.json |
| Scanner mobile | Margens 20 px, título em duas linhas, comando+demos+CLI acessíveis | Margens 20 px, duas linhas, CLI termina y770 em altura 844 | scanner-390-actual.png |
| Tipografia | Inter Variable e JetBrains Mono | Inter Variable confirmada pelo estilo computado e fontes carregadas antes da captura | observacoes.json |
| Mesa desktop | Rail 242 / canvas792 / inspector326, início y245 | Larguras242 / 792 / 326, início y247,59 | workbench-1440-actual.png |
| Tema claro e split | Dois viewports com réguas próprias | Duas capturas com réguas, colunas e cores legíveis no tema claro | split-light-1440-actual.png |
| Relatório mobile | Prancha central e acesso a drawer | Prancha central com pin selecionado, acesso ao inspector termina y813,94 | workbench-390-actual.png |
| Inspector mobile | Conteúdo e três ações, fechamento e foco | Conteúdo real completo em drawer de 695 px, três ações visíveis, foco inicial no fechamento e retorno ao acionador por Esc | inspector-390-actual.png, observacoes.json |
| Evidência desktop | Diff visível na proposta | Evidência tem scroll interno. End mostra o diff em y538–670. As três ações ficam em y685–827, dentro 900 | workbench-1440-inspector-scrolled.png, inspector-scroll.json |

## Diferenças e limites

- Diferença menor de densidade no inspector desktop. O diff real inclui cabeçalho de arquivo e linha de contexto, e começa abaixo da área imediatamente visível. A região é focável e End o torna visível. As três ações permanecem visíveis. O mockup mostra o diff abreviado já aberto.
- Diferença de altura no drawer mobile. A captura aprovada tinha 478 px e a instância real usa 695 px para acomodar evidência e patch completos. O componente cabe em 844 px, mostra o fechamento e as três ações e devolve o foco por Esc.
- O nome de invocação no scanner mudou para pnpm speclens. Asta documentou o conflito do pacote público no npm. Ícones e conteúdo das fixtures agora usam os recursos implementados.
- Em 1366×650, a mesa permite scroll vertical e os painéis ultrapassam a altura inicial. A exigência explícita de primeira viewport do scanner foi observada. O relatório 1440×900 apresenta as ações do inspector inteiras.
- A paisagem real da captura tem mais altura que o recorte ilustrativo. O pan permite consultar suas partes e os pinos permanecem em escala de tela. A prova geométrica automatizada de precisão pertence à suíte E2E executada pelo integrador.

## Cobertura observada

| Estado | Cobertura |
| --- | --- |
| Scanner dark 1366/1440/390 | Observado em captura e geometria |
| Workbench dark 1366/1440/390 | Observado em captura e geometria |
| Split light 1440 | Observado após troca de modo e tema |
| Drawer inspector mobile 390 | Observado por acionamento de teclado, foco e Esc |
| Drawer rail mobile 390 | Observado em captura |
| Reduced motion | Observado com emulação reduce, foco e fechamento funcionais |
| Drawer com movimento normal | Frames de abertura e após 220 ms capturados. Sem afirmação de FPS ou duração medida |
| Overflow horizontal | 0 px nos três viewports observados |
| Console e runtime do frontend | Zero erros nos percursos desta coleta |
| Safari/iOS e Android físicos | Não observado |
| Browser publicado e rede pública do produto | Aguardam a etapa de publicação |
| Telemetria ao vivo, persistência, segurança e benchmark | Fora da repetição desta revisão visual. Integrador mantém as provas próprias |

## Arquivos para reprodução

observe.mjs reproduz os três viewports, os estados de tema e os drawers. A espera por decodificação considera apenas imagens visíveis, porque a amostra decorativa fica oculta e usa carregamento lazy no mobile. inspect-scroll.mjs verifica o alcance de teclado na evidência do inspector.

Os comparativos foram produzidos com o helper compare.py da skill Flash em imagens de dimensões idênticas a DPR 2. Os diretórios compare-scanner-1366 e compare-workbench-1440 preservam overlay, diferença e métricas. Diferença de pixels representa rasterização e alterações de conteúdo/composição, e não uma porcentagem de fidelidade.

Registro de status, decisões e aprendizados na ficha e na cápsula fica sob Asta como integrador único.
