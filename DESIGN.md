# SpecLens — Direção visual

Versão 1.0 · 2 de dezembro de 2026 · LOCK 01

Direção de Vergil sob coordenação de Asta. Estado editorial proposto para aprovação explícita de Lucas. Este documento orienta os próximos portões do briefing.

## Objetivo e aceite deste portão

O SpecLens transforma a inspeção de uma URL em uma mesa de trabalho que conecta achado, posição na página, evidência e correção sugerida. A primeira ação é auditar uma URL pública ou abrir uma das três demonstrações próprias. O relatório deve permitir localizar um defeito e entender a sugestão sem perder o contexto visual.

O público principal reúne desenvolvedores front-end e full-stack, tech leads e designers que revisam interfaces. O portfólio de Lucas aparece na autoria e no rigor da ferramenta.

O LOCK 01 entrega direção, prévias estáticas e Auto-Grill. Seu aceite depende da revisão visual de Lucas. A implementação segue a sequência LOCK 02 a LOCK 06 estabelecida no briefing. A publicação depende da autorização explícita prevista nesse mesmo briefing.

## Fontes e cobertura

| Fonte | Uso | Estado |
| --- | --- | --- |
| Master Prompt fornecido por Lucas, anexo desta operação | Produto, escopo, tokens, stack e portões | Lido pela coordenação nesta operação |
| Handoff de Asta para Vergil | Organização das pranchas e fixture editorial FORMA / Objetos | Proposta de composição |
| Nota local Web Design Antigravity, seção Auto-Grill, linhas 76–83 | Seis eixos de crítica | Trecho consultado por Vergil |
| W3C e web.dev, links nas seções técnicas | Semântica das métricas e dos achados | Fontes primárias de referência |

Linear, Better Stack, Checkly, Frame.io, Replay e Design Spells são referências de intenção declaradas pelo briefing. A composição presente deriva dos requisitos do SpecLens. A cobertura de reprodução de interfaces externas fica como não aplicável ao produto autoral proposto. Estados de execução, motion, medições e comportamento em navegador aguardam os portões de implementação.

## Identidade e composição

A direção se chama Editorial Precision Workbench. A unidade visual é a prancha auditada, cercada por instrumentos discretos. A hierarquia começa pelo comando ou pelo achado selecionado, passa à sua evidência e termina na ação de copiar uma sugestão.

O fundo escuro funciona como chassi. O screenshot conserva integralmente suas cores e é apresentado em uma superfície independente. Réguas, miras de registro e bounding boxes pertencem à camada de anotação. Os pinos coral ocupam posições vinculadas aos achados.

O ritmo editorial usa uma área de comando larga na entrada e três colunas de larguras diferentes no relatório desktop. Os componentes compartilham bordas finas, raios concêntricos e respiro interno. Títulos curtos e informações técnicas organizadas substituem ornamentos textuais.

## Tokens visuais

| Token | Dark Precision | Light Blueprint | Função |
| --- | --- | --- | --- |
| Fundo | `#08090A` | `#F3F4F6` | Página e campo externo |
| Superfície | `#0F1011` | `#FFFFFF` | Comando, rail e inspector |
| Superfície elevada | `#161718` | `#FFFFFF` | Drawer e controle ativo |
| Borda | `#23252A` | `#E5E7EB` | Divisão estrutural |
| Borda enfatizada | `#383B3F` | `#9CA3AF` | Estado selecionado e separação reforçada |
| Texto principal | `#FFFFFF` | `#111827` | Título e conteúdo principal |
| Texto secundário | `#D0D6E0` | `#374151` | Descrição e evidência |
| Texto auxiliar | `#8A8F98` | `#4B5563` | Labels e metadados |
| Texto decorativo | `#62666D` | `#6B7280` | Marcas de régua e separadores sem informação essencial |
| Coral Pulse | `#F02D5E` | `#F02D5E` | Pino crítico e seleção |
| Coral de ação | `#E11D48` | `#E11D48` | Fundo do CTA principal com texto branco |
| Pass | `#4ADE80` | `#166534` | Estado positivo com ícone e texto |
| Warning | `#F59E0B` | `#92400E` | Atenção com ícone e texto |
| Info | `#02B8CC` | `#075985` | Medição e informação com texto |

O CTA usa fundo coral `#E11D48` e texto branco. O cálculo sRGB realizado nesta etapa resulta em contraste de 4,697 para essa combinação. O coral de marca `#F02D5E` com branco resulta em 4,006 e fica nos elementos gráficos previstos. A variante `#F43F5E` fica reservada a destaque gráfico e estados que passem a medição necessária. Labels textuais de severidade recebem uma cor de texto acessível independentemente da cor do ponto. A auditoria do próprio SpecLens verifica cada combinação usada, incluindo hover, foco, disabled e temas.

A elevação usa camadas e rim-light inset `rgba(255,255,255,0.06)`. O screenshot possui raio interno de 12 px, bezel de 8 px e chassi de 20 px. Inputs e botões usam 8 px. Chips de estado usam raio de 9999 px. Um drawer com padding de 16 px e conteúdo interno de raio 8 px usa raio externo de 24 px quando flutuante.

A escala de espaçamento é 4, 8, 12, 16, 24, 32, 48 e 64 px. A linha divisória tem 1 px. O foco usa contorno de 2 px com offset de 3 px, calibrado contra a superfície adjacente. A superfície de comando admite luz radial muito sutil guiada por `--lx` e `--ly`, com posição estática em dispositivos de toque e reduced motion.

## Tipografia

Inter Variable atende display e interface nos pesos 400, 500 e 600. O display usa tracking de `-0.025em`. Os recursos tipográficos previstos são `cv01`, `ss03` e `zero`, sujeitos à disponibilidade no arquivo escolhido. JetBrains Mono atende seletor, código, dimensões, coordenadas e números com `tabular-nums`.

| Uso | Desktop | Mobile | Peso e entrelinha |
| --- | --- | --- | --- |
| Hero | 56–64 px | 36–40 px | 500 / 1.04 |
| Título de relatório | 30 px | 25 px | 500 / 1.25 |
| Título no inspector | 19–20 px | 20 px | 600 / 1.4 |
| Texto de interface | 14 px | 14 px | 400 / 1.5 |
| Input e ações | 14–16 px | 16 px | 500 / 1.4 |
| Metadados e código | 12–13 px | 12–13 px | 400 / 1.5 |

O tamanho mínimo técnico é 12 px no tamanho de leitura da interface. A página capturada pode conter texto menor por ser a evidência auditada. Código comprido tem rolagem horizontal limitada ao bloco e botão de cópia acessível. Texto de interface deve refluir com ampliação e respeitar as configurações do navegador.

As pranchas usam os arquivos variáveis oficiais de Inter e JetBrains Mono. No LOCK 04 serão definidos os subconjuntos e a aplicação dos recursos tipográficos de CSS. O fallback de UI é system-ui e o de código é ui-monospace.

## Entrada e scanner

O masthead contém wordmark SpecLens à esquerda e troca de tema à direita. Na entrada desktop ele também oferece atalhos para Demonstrações e CLI. O símbolo da marca sugere uma lente com marcas de inspeção. A autoria Lucas Melo fica no rodapé, acompanhada pelo contexto de complemento runtime ao LintFixer quando houver link verificado.

A copy principal proposta é “Encontre o defeito.” seguida por “Veja onde corrigir.” O texto de apoio desktop é “Audite acessibilidade, desempenho e layout responsivo. Encontre cada problema na captura e copie uma correção.” No mobile, a segunda frase é “Localize o problema na captura e copie uma correção.”

O campo possui label persistente “URL pública”, placeholder `https://seusite.com` e ação “Auditar URL”. Abaixo ficam as três demos, “E-commerce”, “Dashboard SaaS” e “Landing Editorial”, seguidas do comando copiável `npx speclens https://seusite.com`. Na versão funcional, cada demo abre o relatório canônico de uma fixture própria já auditada. O tempo de abertura é medido no fluxo implementado.

Em 1366 × 650 px, o masthead ocupa 62 px. O conteúdo tem largura máxima de 1150 px e margem lateral de 108 px neste viewport. O título começa em y=112 e divide a faixa com um achado ilustrativo. A barra de comando ocupa y=342–445 e as três demos formam uma única linha. O comando CLI termina em y=631.

Em 390 × 844 px, as margens são de 20 px e o masthead tem 62 px. O título ocupa duas linhas na largura de referência e pode refluir com ampliação. O campo e o botão são empilhados, com altura mínima de 48 px. As três demos ficam em linhas de layout fluido, com área interativa mínima de 44 × 44 px. O bloco CLI e seu botão de cópia permanecem no primeiro viewport. O mockup mobile deve comprovar a distribuição com os textos integrais.

Abaixo do primeiro viewport, três passos explicam o fluxo com conteúdo necessário, “Localize o achado”, “Inspecione a evidência” e “Copie a sugestão”. O rodapé oferece documentação, repositório quando verificado e autoria. O conteúdo permanece acessível pelo scroll nativo.

## Validação, fila e telemetria

| Estado | Conteúdo e comportamento |
| --- | --- |
| Campo vazio | Label, placeholder e CTA disponível para validar ao enviar |
| Formato inválido | Mensagem junto ao campo, `aria-invalid` e associação por `aria-describedby` |
| URL aceita | URL normalizada visível, etapa de segurança aguardando conclusão |
| Fila | Texto “Aguardando uma vaga” e posição somente quando fornecida pelo servidor |
| Em execução | Lista de etapas com estado concluído, ativo ou aguardando |
| Cache hit | “Relatório em cache” com data da execução e ação “Auditar novamente” |
| Cancelado | “Auditoria cancelada” e ação para iniciar outra execução |
| Falha | Código tipado traduzido para texto, preservação da URL e alternativa CLI copiável |

As etapas internas seguem o contrato SSE do briefing. A interface as nomeia “URL validada”, “Destino verificado”, “Desktop carregado”, “Desktop auditado”, “Mobile carregado”, “Mobile auditado”, “Sugestões geradas” e “Relatório salvo”. Um evento só conclui a célula correspondente após recebimento real. Reconexão e replay deduplicam por identidade do evento. O tempo decorrido reflete o relógio real da execução.

O heartbeat mantém a conexão e recebe tratamento técnico. O indicador visual de conexão muda apenas quando seu estado exige atenção. Desconectar ou sair da execução aciona o cancelamento previsto no contrato. Uma execução cancelada apresenta os dados disponíveis como incompletos até a confirmação do estado final.

Erros incluem SSRF_BLOCKED, BOT_CHALLENGE_DETECTED, NAVIGATION_TIMEOUT, DNS_FAILED e QUEUE_FULL. Para SSRF_BLOCKED, a copy é “Este destino está bloqueado para auditoria pela web.” Para timeout, “A página excedeu o tempo de carregamento.” Mensagens evitam expor o endereço resolvido, credenciais ou stack traces. A interface oferece tentativa coerente com o código e comando CLI quando aplicável.

## Relatório desktop

Em 1440 × 900 px, o relatório tem masthead de 62 px e a mesa começa em y=245. As margens são de 26 px e os vãos entre colunas têm 14 px. Nas pranchas, o rail ocupa 242 px, o canvas 792 px e o inspector 326 px. A toolbar do canvas tem 57 px. Divisórias mantêm o alinhamento vertical. O canvas retém o maior espaço contínuo.

O resumo exibe URL final, data da auditoria, estado concluído, score e cinco pilares. Métricas usam unidades explícitas. O selo “Medição sintética” acompanha LCP, CLS, FCP e TTFB, com detalhes do ambiente e da janela de observação. O score tem explicação acessível da fórmula e da versão do motor. A data e a origem do relatório acompanham as opções de compartilhamento.

A toolbar oferece “Desktop 1440”, “Mobile 390” e “Split”, com indicação textual do modo ativo. O desktop referencia 1440 × 900 e o mobile 390 × 844 como viewports de captura, mesmo quando a imagem de página inteira tiver altura maior. Zoom, ajustar à tela e reposicionar ficam próximos ao canvas. Os filtros por pilar e severidade pertencem ao rail.

O rail apresenta número do pino, severidade escrita, título, viewport e seletor abreviado. O título integral fica disponível no item expandido. A lista usa seleção única e navegação por teclado coerente com os elementos escolhidos. Um resultado vazio diz “Nenhum achado neste filtro” e oferece limpar os filtros. A contagem total se mantém distinta da contagem filtrada.

O canvas exibe a imagem sobre fundo de instrumentação discreta. Réguas de 1 px usam coordenadas CSS da captura. Os valores X e Y acompanham o ponteiro e, pelo teclado, o centro do achado ativo. Uma mira indica a origem do documento. Réguas e grid têm contraste reduzido e função auxiliar.

## Coordenadas, pinos, zoom e split

A geometria preserva `{x, y, width, height, pageWidth, pageHeight}` e o viewport de origem. A transformação de apresentação usa a mesma escala e translação para screenshot, retângulos e âncoras dos pinos. A normalização divide x e width por pageWidth e y e height por pageHeight. O DPR do arquivo é tratado na relação entre pixels da imagem e pixels CSS antes do posicionamento.

O retângulo acompanha o bounding box completo. O pino numerado ancora em um canto do retângulo, com preferência pelo canto superior direito quando há espaço. Quando precisar deslocar o pino para evitar oclusão, uma linha liga o pino à âncora real. A área interativa tem pelo menos 44 × 44 px em tela, independentemente do zoom do screenshot. Sobreposição de pinos oferece lista dos achados daquela região. O achado selecionado continua visível na lista.

Selecionar um item centraliza sua região por pan e aplica zoom apenas quando necessário para torná-la legível. Selecionar um pino abre seu inspector. O foco de teclado acompanha a ação iniciada sem alternâncias inesperadas entre lista e canvas. Uma ação “Voltar ao achado” reapresenta o enquadramento correspondente.

O pan funciona por arraste na área própria. Botões de mover e ajustar, zoom por controle explícito e seleção pela lista oferecem acesso equivalente por teclado. O scroll da página continua disponível nas bordas e nas áreas de conteúdo. A interface indica quando o gesto é aplicado ao canvas.

No split, desktop e mobile têm escalas próprias e o mesmo identificador de achado selecionado quando houver correspondência de fingerprint ou regra/elemento. Achados exclusivos de um viewport recebem essa indicação. A comparação começa alinhada ao topo, com opção de navegar para a evidência correspondente. Se a largura útil comprometer leitura, o modo abre como alternância entre as duas capturas preservando a seleção.

## Relatório mobile e intermediário

Em 390 × 844 px, o relatório mostra masthead compacto, domínio abreviado com acesso ao valor integral, resumo de score e quantidade, switch de viewport e canvas. Um botão “Achados” abre o rail como drawer. Selecionar um pino abre o inspector como bottom sheet com título e fechamento sempre acessíveis.

O bottom sheet usa até aproximadamente 85svh e rolagem interna do conteúdo. A prancha de referência abre a 478 px de altura com todos os controles de cópia visíveis. Um botão de fechar é alcançável por toque e teclado. Esc fecha e devolve o foco ao acionador ou a um elemento de retorno persistente. O plano de fundo fica inerte durante o modal. A estrutura mantém scroll do documento e administra o gesto do drawer sem `overflow: hidden` no body.

O inspector prioriza título, causa, medida e sugestão. Seletor e snippet vêm a seguir. As ações de cópia ficam no fluxo do drawer, com espaço para safe area e com indicação de sucesso junto à ação usada. A altura dinâmica da barra do navegador entra no QA mobile.

Em 768 × 1024 px, o rail pode permanecer visível com largura de 240 px e o inspector abre como drawer. Entre 1024 e 1279 px, o inspector usa drawer para preservar o canvas. A partir de 1280 px, as três colunas são o arranjo preferencial, condicionado à largura mínima útil da prancha. A decisão deve responder à área disponível e à ampliação de texto.

## Inspector e correções sugeridas

O inspector contém severidade e título, causa objetiva, critério ou métrica, viewport, seletor, snippet HTML escapado, diff sugerido e ações. O achado de exemplo é “Contraste insuficiente”. O inspector mostra texto e fundo observados, razão de contraste medida e combinação sugerida calculada pelo motor.

“Copiar Patch” é a ação primária do contexto selecionado. “Copiar Review PR (Markdown)” e “Copiar Prompt SDD” são ações secundárias. No mobile, o rótulo exibido para a primeira ação pode usar “Copiar Review PR”, mantendo o formato no nome acessível. O sucesso mostra “Patch copiado”, “Review copiado” ou “Prompt copiado” em região de status. Uma falha de clipboard oferece seleção manual do conteúdo. Os três formatos preservam origem, regra e caráter sugerido da correção.

O patch de contraste busca uma cor válida de acordo com o limiar aplicável. A medição identifica condições que exigem revisão, como fundo em imagem, gradiente ou transparência sem composição resolvida. Labels acessíveis exigem texto significativo para a função. Se a evidência não permitir inferir um nome confiável, o inspector oferece instrução de revisão em vez de inventar uma descrição. Sugestões de overflow priorizam a causa geométrica observada, como min-width de um filho flexível. Cada sugestão inclui a condição que ainda precisa de validação após aplicação.

Todo snippet, seletor e erro externo é exibido como texto escapado. O front-end usa elementos semânticos para código e descrição. Dados hostis passam pelo mesmo tratamento em PDF/HTML exportável, CLI HTML e metadados públicos futuros.

## Interpretação dos achados

Uma dimensão inferior a 24 × 24 CSS px é um candidato de inspeção. O motor considera espaçamento e as exceções de alvo equivalente, conteúdo inline, controle do agente de usuário e apresentação essencial ao atribuir um achado ao critério 2.5.8. Um sinal geométrico incompleto recebe indicação de revisão. Essa semântica segue a documentação do W3C. [Entendimento do critério 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)

O pilar Vitals apresenta dados sintéticos da execução com janela, viewport e condições de coleta. LCP e CLS integram os Core Web Vitals, juntamente com INP. FCP e TTFB aparecem como métricas complementares. O MVP descrito coleta LCP, CLS, FCP e TTFB. A interface declara esse conjunto e mantém a interpretação limitada à execução de laboratório. [Web Vitals](https://web.dev/articles/vitals), [Diferenças entre laboratório e campo](https://web.dev/articles/lab-and-field-data-differences)

Resultados do axe e verificações geométricas descrevem cobertura automatizada. O relatório oferece evidência por achado e pode destacar itens que pedem revisão manual. O score comunica a fórmula do SpecLens e seu escopo. A visualização deve tornar compreensível a diferença entre ausência de achados automatizados e cobertura avaliada.

## Histórico e compartilhamento

O histórico mostra data, score anterior, score atual e grupos “Resolvidos”, “Novos” e “Persistentes” derivados dos fingerprints. O gráfico tem tabela textual equivalente. Um delta exige mesma URL normalizada, versão do motor compatível e ambiente comparável. Quando houver mudança material, a interface identifica a condição e oferece leitura separada das execuções.

Na primeira execução, o estado diz “Primeira auditoria desta URL”. A reauditoria pode usar cache recente, identificado com horário. A ação de forçar nova execução informa o estado de cota retornado pelo servidor. A interface preserva o relatório anterior quando a nova auditoria falha.

O botão “Compartilhar relatório” copia o endereço permanente e confirma a ação. A OG dinâmica contém domínio, score por pilar, contagem, identidade SpecLens e data da execução. URLs públicas e metadados passam por lista branca, com tratamento explícito de parâmetros sensíveis no endereço de exibição. A captura só entra na OG após verificação do uso e do conteúdo previsto no portão correspondente.

## Motion e estados de interação

| Interação | Gatilho e alvo | Transformação e tempo padrão | Reduced motion |
| --- | --- | --- | --- |
| Telemetry Cascade | Evento SSE confirmado, célula `data-telemetry-step` | Opacity de entrada, 160 ms, stagger 40 ms apenas para lote real recebido, `power2.out` | Opacity em até 100 ms |
| Seleção bidirecional | Item ou pino ativado, wrapper `data-audit-transform` | Translate e scale até a região útil, 320 ms, `power2.out` | Atualização direta ou fade de até 100 ms |
| Bounding box ativo | Mudança de seleção, overlay `data-finding-bounds` | Scale de 0.985 a 1 e opacity, 220 ms, `back.out(1.2)` | Opacity de até 100 ms |
| Switch tátil | Pointer ou teclado, botão `data-viewport-option` | Scale 0.96 ao pressionar e retorno em 180 ms, `back.out(1.4)` | Retorno imediato |
| Drawer | Abrir ou fechar, painel `data-inspector-drawer` | TranslateY curto e opacity, 180 ms, `power2.out` | Opacity de até 100 ms |
| Cópia | Clipboard confirmado, status da ação | Opacity do feedback em 100 ms | Mesmo limite |

GSAP 3 administra apenas transform e opacity das interações previstas. A troca semântica de estado aplica classes de estilo de forma direta. O pan imediato de arraste acompanha o input com atualização por frame enquanto necessário. Tweens anteriores são interrompidos no mesmo alvo ao trocar rapidamente de seleção. Cleanup remove listeners e animações no unmount. Cada propriedade transform tem um único dono ou um wrapper dedicado.

Conteúdo e foco são disponibilizados antes de efeitos de entrada. O relatório conserva layout estável enquanto imagens decodificam, reservando sua proporção real. A transição scanner → relatório mantém URL e estado da execução até o destino estar pronto. Eventos ao vivo usam `aria-live` com anúncio conciso das etapas e evitam leitura duplicada no replay.

## Assets e prévias do LOCK 01

As pranchas usam uma página fictícia própria chamada FORMA / Objetos para demonstrar a relação entre captura, pino e inspector. Essa página é uma composição ilustrativa neste portão. Sua conversão em fixture controlada e a coleta real dos achados pertencem ao LOCK 03. Relatórios e telemetria nas pranchas recebem o rótulo “Prévia ilustrativa”. Os escores, deltas e etapas retratam estados de exemplo. A razão de contraste da amostra foi calculada para as cores da composição. O recibo das prévias registra fonte tipográfica, dimensões e revisão visual feita pela coordenação.

| Arquivo em `design/lock-01` | Viewport | Estado apresentado |
| --- | --- | --- |
| `scanner-1366.png` | 1366 × 650 | Entrada dark com comando, demos e CLI |
| `scanner-390.png` | 390 × 844 | Entrada mobile com ação no primeiro viewport |
| `telemetria-1366.png` | 1366 × 650 | Execução ilustrativa com as oito etapas e opção de cancelar |
| `workbench-1440.png` | 1440 × 900 | Rail, prancha desktop e inspector |
| `workbench-390.png` | 390 × 844 | Canvas mobile com acesso aos achados |
| `inspector-390.png` | 390 × 844 | Inspector aberto e ações de cópia |
| `split-light-1440.png` | 1440 × 900 | Comparação desktop/mobile em Light Blueprint |

Asta compôs e conferiu as pranchas em PNG a 2×, com os viewports lógicos acima. A ilustração da luminária e a página da FORMA foram desenhadas para estas composições. Os arquivos das fontes vieram da distribuição Google Fonts. [Inter](https://github.com/google/fonts/tree/main/ofl/inter) · [JetBrains Mono](https://github.com/google/fonts/tree/main/ofl/jetbrainsmono)

Os assets definitivos das três fixtures pertencem ao projeto e terão origem/licença registradas ao serem criados ou incorporados. Ícones de interface devem ter linguagem consistente, nome acessível quando acionáveis e licença documentada no lock de implementação.

## Auto-Grill de seis eixos

Esta revisão adapta os seis eixos da nota local ao produto técnico especificado por Lucas. As condições de intro, WebGL, scroll imersivo e curva cinematográfica dependem do escopo de cada experiência. No SpecLens, a evidência espacial, a responsividade e a rapidez de acesso governam a solução.

| Eixo | Crítica e decisão revisada | Evidência de direção e prova posterior |
| --- | --- | --- |
| 1. Silhueta e qualidade arredondada | O scanner tem comando dominante e o relatório usa rail, canvas e inspector em proporções distintas. Raios derivam do padding. A hierarquia permanece legível em escala de cinza. | Scanner e workbench inspecionados em escala de cinza. Comando, captura e inspector mantêm hierarquia pelas proporções. |
| 2. Abertura e continuidade | Input e demos ficam no primeiro viewport. Conteúdo inicial está disponível antes de motion. A troca para relatório espera dados e geometria. | Scanner 1366 e 390 como prova estática. Interrupção, Voltar, F5, deep link e LCP exigem fluxo real. |
| 3. Profundidade e costura física | Três planos funcionais compõem a mesa, chassi, screenshot e anotações. A continuidade está na mesma seleção ao trocar viewport e abrir inspector. | Workbench desktop/mobile e split. Geometria e foco dependem do motor e da implementação. |
| 4. Curva cinematográfica | O ritmo segue quatro ações do usuário, iniciar, receber etapas, localizar e copiar. O momento de maior ênfase é o enquadramento do achado com evidência. | Quadro de telemetria e tabela de motion. Sincronia SSE e tempo de resposta serão observados em execução. |
| 5. GSAP tátil e recursos | Transform e opacity têm alvos definidos, interrupção e cleanup. Reduced motion limita duração e deslocamento. A superfície de trabalho usa imagem e overlays DOM. | Contrato de motion e teste futuro de cliques rápidos, teclado e desmontagem. |
| 6. Voz humana | A copy nomeia ações, causas e medidas. Os textos de erro preservam contexto e oferecem ação possível. Números de exemplo recebem identificação. | Revisão editorial desta versão. Lucas valida voz e direção junto às pranchas. |

Parecer de Vergil, a direção está coerente para revisão visual de Lucas. O aceite humano permanece pendente. Prévias estáticas demonstram composição e estados desenhados. A validação de comportamento depende dos locks de implementação.

## Handoff para Jarvis e verificação

Após a aprovação explícita de Lucas para este portão, Asta registra a versão aprovada e seus arquivos. Jarvis começa pelo núcleo e pelos dados no LOCK 02. A UI do LOCK 04 usa React 19, TypeScript estrito, Next.js App Router, Tailwind v4 e GSAP 3 conforme o briefing e as versões estáveis verificadas na instalação.

O handoff preserva tokens, tipografia, raios, copy aprovada, relação entre painéis, gestos e comportamento de foco. Mudança localizada solicitada por Lucas atualiza a versão e as pranchas afetadas antes de sua implementação. A engenharia pode ajustar detalhes de semântica ou medição para cumprir os critérios, registrando a razão e submetendo alterações visuais materiais à coordenação.

| Critério futuro | Prova exigida |
| --- | --- |
| Primeiro viewport | Capturas reais em 1366 × 650 e 390 × 844 com comando, demos e CLI acessíveis |
| Responsividade | Overflow horizontal da página igual a 0 px em 390, 768, 1366, 1440 e 1920, nas alturas do briefing |
| Geometria | Bounding boxes confrontados com os elementos reais das fixtures após zoom, pan, troca de viewport e split |
| Acessibilidade | Axe sem violações críticas/sérias em dark/light, teste de teclado, foco, Esc e ampliação |
| Dados | Eventos SSE reais, erros tipados, demos seedadas por auditoria e evidência de cache |
| Inspector | Conteúdo externo escapado e cópia íntegra de Patch, Review PR e Prompt SDD |
| Motion | Reduced motion, interrupção de tween, desmontagem e navegação interrompida observados |
| Histórico | Execução controlada com defeito e correção, delta por fingerprint e condições comparáveis |
| Compartilhamento | Relatório persistido, URL pública e imagem OG com dados da execução correspondente |

## Conferência do LOCK 01

As sete pranchas foram renderizadas localmente no Windows com Pillow e inspecionadas em cores. Scanner e workbench também foram inspecionados em escala de cinza. A verificação das dimensões usa o arquivo PNG, enquanto a posição dos controles do scanner usa pixel lógico sobre a composição. O campo, o CTA, as três demos e o comando CLI cabem nas duas alturas de referência. O contraste do CTA principal com texto branco é 4,70:1 nos dois temas. O achado de contraste usa `#B4A692` sobre `#F4EFE7` (2,08:1) e a amostra de patch usa `#756856` (4,74:1).

Interação, ordenação de foco, estabilidade de layout, contraste dos estados em navegador, SSE, precisão do motor e auditoria Axe são critérios para as próximas etapas. A próxima ação é obter a aprovação visual desta versão pelo Lucas.

O recibo de cada lock identifica ambiente, comandos, artefatos, resultados, limitações e próxima ação. A coordenação mantém ficha e cápsula do projeto e registra a aprovação de Lucas quando ocorrer.
