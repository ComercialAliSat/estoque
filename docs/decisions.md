# Pontos a confirmar / decisões tomadas em modo autônomo

Formato: data · dúvida · escolha · motivo.

- 2026-11-08 · Os .docx (Especificação v1.2, PRD, TRD, Fluxo) não estavam no computador; só o texto da Especificação colado no chat (truncado na seção 6). · Usei o texto colado como fonte (`docs/especificacao-resumo.md`) e o mapa de telas em `src/modules/estoque/screens/registry.ts`. · É o que existe; PRD/TRD não consultados, RN-001 a RN-019 só as citadas na especificação.
- 2026-11-08 · Pasta e repositório. · Pasta `C:\Users\alisa\Downloads\estoque`, clone de github.com/ComercialAliSat/estoque, branch `main`. · Indicado pelo dono.
- 2026-11-08 · Não há Supabase/Docker confirmados para rodar localmente. · Camada de dados por interface (`data/`): adaptador **demo** (memória + localStorage, com seed) ligado por padrão e adaptador **supabase** esboçado; migrations SQL com RLS escritas em `supabase/migrations/`. Regras de negócio ficam em funções puras testadas (`domain/`). · Permite navegar de manhã sem infraestrutura; a validação de RLS contra Postgres real fica registrada em `bloqueios.md`.
- 2026-11-08 · Excel. · Exportação em CSV (UTF-8 com BOM, separador `;`) e em `.xls` HTML compatível com Excel, sem dependência externa. · Evita biblioteca com falhas conhecidas; abre no Excel.
- 2026-11-08 · Verificação em duas etapas (A02). · Simulada no modo demo (código fixo `000000`); real depende do TOTP do Supabase (MFA). · Não inventar segredo.
- 2026-11-08 · Saída sem nota na mesma empresa (G04/G12). · Padrão: exige nota; parâmetro em N11 permite desligar. · Mais seguro (RN-015).
- 2026-11-08 · Custo de kit inclui montagem. · Padrão "não" (soma só componentes), parâmetro em N11. · Mais simples.
- 2026-11-08 · UF de origem da empresa (para sugerir tributação em G02/K02). · Assumida "RS" (constante `DEFAULT_ORIGIN_UF`); cadastro de UF por empresa fica para N06. · Não inventar dado fiscal; a regra em si é dado editável (C13).
- 2026-11-08 · Códigos de barras das etiquetas. · Code 39 gerado em SVG sem dependência; QR/Datamatrix ficam para quando o modelo da impressora for definido (B04). · Mais simples e imprimível no navegador.
- 2026-11-08 · Fluxo G12 → K02 e G04 → K02. · K02 é a única tela que transmite a nota (saída, transferência entre empresas ou manual); a baixa de estoque acontece junto da autorização (RN-015). · Evita duas rotas para a mesma regra.
- 2026-11-08 · H02 pede "custo médio", mas a RN-020 diz custo por série específica, sem custo médio. · H02 mostra a faixa de custo por série (mín a máx) e avisa que não há custo médio. · A regra nova (RN-020) vale sobre o texto antigo.
- 2026-11-08 · Transferência a técnico terceiro (N3) dentro da mesma empresa. · Sem nota (a JRN-10 só prevê nota entre empresas); só vira nota se o parâmetro de N11 exigir para "entre locais". · Segue o caminho da jornada.
- 2026-11-08 · Depreciação (L01/L02). · Linear simples, com a vida útil digitada pela pessoa (guardada no navegador); nenhuma taxa é assumida. · Regra contábil precisa ser validada pelo contador.
- 2026-11-08 · Prazo legal de cancelamento da NF-e (K04). · Não validado pelo sistema; aviso na tela. · Não inventar regra fiscal.
- 2026-11-08 · Produtos, clientes e fornecedores são compartilhados entre as empresas; locais, tributação e tudo o que é operacional têm company_id. · Segue "cadastro único para as duas empresas" (C05). · Mais simples e coerente com a especificação.
- 2026-11-08 · Preço de compra ausente (nulo) no lote ou na série. · Permitido no rascunho; bloqueia iniciar a conferência (lote) e fechar (série), conforme RN-020 e E03. · Cobre o caso de XML sem preço.
- 2026-11-08 · Modo offline da conferência. · Leituras sem internet ficam em localStorage e sobem ao reconectar, com nova validação; fechar exige internet. · Pedido na especificação; sem teste automatizado de reconexão.
- 2026-12-02 · Retirada de telas pedida pelo cliente. · Saem I07, K05, L01 a L03, M03, N07, N08, N10, N11 (114 telas). Custo, depreciação e payback ficam por série no contrato (I05). Parâmetros seguem nos valores padrão (sem tela); exportações continuam registradas na auditoria (N09). · Pedido direto do cliente.

## Ajustes pedidos após o primeiro teste (14/12/2026)

- Clientes (C05 a C07) saíram: o cadastro é do Argos. Os dados continuam na demonstração até a integração existir.
- Custos da importação passaram para dentro da D06 (a D08 saiu). Ao lançar, cada nota vira uma entrada com o custo real por unidade, aguardando a leitura das séries. Tributos recuperáveis (lucro real) entram no custo se forem lançados: confirmar com o contador.
- Relatórios de estoque (H07) unidos à posição (H01).
- Demanda no Argos e e-mail do pedido de compra ficam na fila de eventos; nada é enviado até a integração ser ligada.
- Leitura de documentos por IA na importação: não implementada (precisa de função no servidor e chave de API). Há leitura do XML e da chave da NF-e.
- Publicação: mesma conta Cloudflare do rastreamento, em projeto Pages separado.
- Todas as telas gravam no banco (migração 0011). Cadastros e operações ficam como documentos em `est_docs`; séries, movimentos e histórico nas tabelas próprias. Cada operação é gravada numa transação única por `est_apply_changes`, só para administradores. Login novo continua sendo criado no painel do Supabase. Documentos não têm controle de edição simultânea (séries têm).
- 2026-12-14 · Política DIFAL (C17) e tributação do ativo imobilizado (C18). · DIFAL: registro novo a cada alteração; cálculo = valor × (percentual + FCP) na venda a não contribuinte. Ativo imobilizado: CFOP da tabela nos produtos marcados. · Confirmar com o contador: fórmula, faixas de AP e PR e o sentido das duas colunas zeradas.

- Kits (C19): o kit não tem estoque próprio. A disponibilidade é calculada pelos componentes e a venda baixa cada um quando a nota é autorizada. As ordens de montagem (J14 a J16) saíram do menu.

- ICMS na venda (16/12/2026, informado pelo usuário; confirmar com o contador): imobilizado CST 41, CFOP 5551/6551, sem tributos, cBenef RS051514; revenda CST 51, CFOP 5102/6102, 17% com diferimento de 29,4118%, cBenef RS052158.
- Remessa para troca/substituição (saída "troca"): CFOP 5949/6949, sem cBenef, ICMS 0; imobilizado CST 41; revenda CST 00 com a alíquota estadual (17% no RS; 12% ou 7% fora; 4% importado).

- 2026-12-18 · Regras combinadas para a integração com o Argos (entrada de notas pelo Financeiro com pedido de séries ao Estoque; devolução em quarentena e triagem pelo Jean; insumos informados pelo técnico na OS). · Registradas em `docs/regras-integracao-argos.md`, com o que já existe e o que falta. · Pedido do usuário; nada é enviado até a integração ser ligada.
- 2026-12-18 · Número de série pode se repetir em produtos diferentes (pedido do usuário). · O segundo produto grava "SÉRIE~CÓDIGO-DO-PRODUTO"; ao bipar um número repetido as telas perguntam o produto. No mesmo produto continua recusado. · Sem mudança no banco.
- 2026-12-18 · Frete na entrada por nota (dividido pelo valor dos itens, entra no custo) e entrada de kit pronto pela nota de auditoria (lança cada componente; o kit não tem saldo próprio). · Frete como custo: confirmar com o contador.

## 2026-12-18 — Entrada sem série, ordem dos códigos e listas com busca
- Item de produto sem número de série entra pela quantidade ao fechar a conferência (menos faltas aprovadas); o estorno devolve a quantidade, se ainda houver saldo.
- Produtos aparecem sempre na ordem numérica do código (P-2 antes de P-10, P-99 antes de P-100).
- `Select` vira campo com busca quando as opções vêm do cadastro ou passam de 5; escolhas fixas e curtas continuam lista simples.

## 2026-12-18 — Menu mais curto
- Saem do menu e passam a ser abertas por botão: grupos e categorias, montagem de kits e códigos-mãe (em Produtos); política DIFAL e ativo imobilizado (em Tipos de tributação); ajustes de auditoria (em Entradas).
- Pendências e pontos a confirmar aparecem no Painel inicial; o sino leva para lá.
- Saem do menu sem botão: leitor universal (segue em Códigos-mãe, "Ler código"), configuração inicial e áreas e permissões (permissões virão da integração com o Argos; continuam editáveis por usuário).

## Traxor: tudo para venda (22/12/2026)
Produtos e dados de tributação são globais (já valem para as duas empresas). Na TRAXOR a venda e a remessa para troca sempre seguem a regra de revenda (CST 51, CFOP 5102/6102, cbenef RS052158), mesmo que o produto esteja como imobilizado (C) no cadastro. A empresa é identificada pelo nome (contém "traxor") em `isResaleOnly`. Quantidades e séries da Traxor entram por nota de auditoria. Comodato não foi bloqueado.
