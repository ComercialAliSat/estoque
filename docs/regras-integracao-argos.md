# Regras combinadas para a integração com o Argos

Definidas pela Ali Sat em 18/12/2026. Valem quando a integração for ligada; hoje nada é enviado ao Argos.
Coluna "Situação" = o que o sistema já faz ou não faz neste momento.

## 1. Entrada de notas e números de série

- A nota de compra entra pelo **Financeiro** (no Argos).
- O Financeiro **solicita ao Estoque** a leitura dos números de série dessa nota.
- O Estoque lê os números de série e só então a entrada fica completa.

| Parte | Situação |
|---|---|
| Entrada com leitura de séries (E01 a E04) | Existe. Hoje a entrada é criada dentro do próprio estoque. |
| Receber a nota do Financeiro e abrir a entrada "aguardando séries" | **Falta** (depende da integração). Evento sugerido: `nota.compra.recebida` (Argos → Estoque). |
| Avisar o Financeiro que as séries foram lidas | **Falta**. Evento sugerido: `entrada.series_conferidas` (Estoque → Argos). |

## 2. Equipamento que volta de cliente

- Todo equipamento que volta do cliente vai para a **quarentena**.
- Depois, o **Jean** tira da quarentena e decide: **voltar ao estoque** ou **perda**.

| Parte | Situação |
|---|---|
| Devolução e retorno de comodato vão sempre para a quarentena | Existe (G08, I06). |
| Triagem da quarentena para estoque ou perda | Existe (G09), mas **qualquer usuário com permissão** pode fazer. |
| Só o Jean pode fazer a triagem | **Falta**: precisa de uma permissão própria para "triagem da quarentena" e de marcar o usuário do Jean. |

## 3. Insumos da ordem de serviço

- Na ordem de serviço, o **técnico já informa os insumos usados**.
- Ao finalizar a OS, o Estoque baixa esses insumos (saída "consumo de OS").

| Parte | Situação |
|---|---|
| Insumos na OS e baixa ao finalizar (J05 a J09) | Existe. A baixa usa o custo de compra do estoque. |
| Receber a OS e os insumos informados pelo técnico no Argos | **Falta** (depende da integração). Evento sugerido: `os.finalizada` (Argos → Estoque) com a lista de insumos e quantidades. |

## Pontos a confirmar

- Quem pode fazer a triagem além do Jean (um substituto)?
- Se faltar saldo do insumo ao finalizar a OS: bloquear (hoje) ou baixar mesmo assim e avisar?
