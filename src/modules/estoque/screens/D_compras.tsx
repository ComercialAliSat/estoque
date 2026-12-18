import { useState, type ComponentType } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Btn, Card, ConfirmButton, DataTable, Empty, Field, Input, KV, LinkBtn, PageHeader, ReadOnlyBanner, ReasonButton, Select, StatusBadge, useAct } from "../components/ui";
import { conferenceSummary } from "../domain/inbound";
import { landedCost } from "../domain/importacao";
import { cancelOrder, closeOrderWithPending, decideOrder, issueOrder, saveOrder } from "../domain/purchasing";
import { D06 } from "./importacaoNova";
import { brl, dt } from "../format";
import { p, to } from "../routes";
import { useCtx } from "../session";

const supplierName = (db: import("../domain/types").Db, id: string) => db.suppliers.find((s) => s.id === id)?.name ?? "—";
const orderTotal = (o: import("../domain/types").PurchaseOrder) => o.items.reduce((a, i) => a + i.qty * i.unitPrice, 0);

// ---- D01 ----
function D01() {
  const ctx = useCtx();
  const [st, setSt] = useState("");
  const rows = ctx.db.orders.filter((o) => ctx.companyIds.includes(o.companyId) && (!st || o.status === st));
  return (
    <>
      <PageHeader code="D01" title="Pedidos de compra" actions={<><LinkBtn to={p("/compras/aprovacoes")}>Aprovações</LinkBtn>{!ctx.readOnly && ctx.can("financeiro", "criar") && <LinkBtn variant="primary" to={p("/compras/pedidos/novo")}>Nova requisição</LinkBtn>}</>} />
      {ctx.readOnly && <ReadOnlyBanner />}
      <div className="mb-3"><Select className="max-w-52" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Todas as situações</option>{["rascunho", "aguardando", "aprovado", "rejeitado", "emitido", "parcial", "recebido", "encerrado", "cancelado"].map((s) => <option key={s}>{s}</option>)}</Select></div>
      <DataTable rows={rows} cols={[
        { h: "Pedido", cell: (o) => o.number }, { h: "Fornecedor", cell: (o) => supplierName(ctx.db, o.supplierId) },
        { h: "Responsável", cell: (o) => ctx.db.profiles.find((x) => x.id === o.responsibleId)?.name ?? "—" }, { h: "Situação", cell: (o) => <StatusBadge s={o.status} /> }, { h: "Valor", cell: (o) => `${o.currency} ${orderTotal(o).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, right: true },
      ]} onRow={(o) => p(to("/compras/pedidos/:id", { id: o.id }))} empty={<Empty text="Nenhum pedido ainda." action={<LinkBtn variant="primary" to={p("/compras/pedidos/novo")}>Nova requisição</LinkBtn>} />} />
    </>
  );
}

// ---- D02 ----
function D02() {
  const ctx = useCtx();
  const act = useAct();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const cur = sp.get("editar") ? ctx.db.orders.find((o) => o.id === sp.get("editar")) : undefined;
  const [supplierId, setSupplier] = useState(cur?.supplierId ?? "");
  const [currency, setCurrency] = useState(cur?.currency ?? "BRL");
  const [items, setItems] = useState(cur?.items.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })) ?? [{ productId: "", qty: 1, unitPrice: 0 }]);
  const [responsibleId, setResponsible] = useState(cur?.responsibleId ?? "");
  const upd = (i: number, patch: Partial<(typeof items)[number]>) => setItems(items.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const run = (submit: boolean) => {
    if (!ctx.company) return;
    act((db) => {
      if (submit && !responsibleId) throw new Error("Escolha a pessoa responsável: é ela que recebe a demanda no Argos.");
      return saveOrder(db, { id: cur?.id, companyId: ctx.company!.id, supplierId, currency, items, responsibleId: responsibleId || undefined }, submit, ctx.user.id);
    }, {
      ok: submit ? "Enviado para aprovação." : "Rascunho salvo.", go: (o) => (submit ? p(to("/compras/pedidos/:id", { id: o.id })) : p("/compras/pedidos")),
    });
  };
  return (
    <>
      <PageHeader code="D02" title={cur ? `Ajustar ${cur.number}` : "Nova requisição ou pedido"} subtitle={cur?.rejectReason ? `Rejeitado: ${cur.rejectReason}` : "Pedido não gera estoque."} />
      {ctx.readOnly && <ReadOnlyBanner />}
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Fornecedor"><Select value={supplierId} onChange={(e) => { setSupplier(e.target.value); const s = ctx.db.suppliers.find((x) => x.id === e.target.value); if (s) setCurrency(s.currency); }}><option value="">Escolha…</option>{ctx.db.suppliers.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Empresa compradora"><Input value={ctx.company?.name ?? "—"} disabled /></Field>
          <Field label="Moeda"><Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></Field>
          <Field label="Pessoa responsável" hint="Recebe a demanda no Argos e um e-mail."><Select value={responsibleId} onChange={(e) => setResponsible(e.target.value)}><option value="">Escolha…</option>{ctx.db.profiles.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        </div>
        <h3 className="mb-2 mt-4 text-sm font-semibold">Itens</h3>
        {items.map((it, i) => (
          <div key={i} className="mb-2 grid gap-2 sm:grid-cols-[1fr_100px_140px_auto]">
            <Select aria-label="Produto" value={it.productId} onChange={(e) => upd(i, { productId: e.target.value })}><option value="">Produto…</option>{ctx.db.products.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</Select>
            <Input aria-label="Quantidade" type="number" min={1} value={it.qty} onChange={(e) => upd(i, { qty: Number(e.target.value) })} />
            <Input aria-label="Preço unitário" type="number" min={0} step="0.01" value={it.unitPrice} onChange={(e) => upd(i, { unitPrice: Number(e.target.value) })} />
            <Btn variant="ghost" onClick={() => setItems(items.filter((_, k) => k !== i))} disabled={items.length === 1}>Remover</Btn>
          </div>
        ))}
        <Btn variant="secondary" onClick={() => setItems([...items, { productId: "", qty: 1, unitPrice: 0 }])}>+ Item</Btn>
        <p className="mt-2 text-xs text-slate-500">Anexos: ficam no armazenamento privado do Supabase (não disponível no modo demonstração).</p>
        <div className="mt-4 flex gap-2">
          <Btn onClick={() => run(true)} disabled={ctx.readOnly}>Enviar para aprovação</Btn>
          <Btn variant="secondary" onClick={() => run(false)} disabled={ctx.readOnly}>Salvar rascunho</Btn>
          <Btn variant="ghost" onClick={() => nav(p("/compras/pedidos"))}>Cancelar</Btn>
        </div>
      </Card>
    </>
  );
}

// ---- D03 ----
function D03() {
  const ctx = useCtx();
  const act = useAct();
  const rows = ctx.db.orders.filter((o) => ctx.companyIds.includes(o.companyId) && o.status === "aguardando");
  return (
    <>
      <PageHeader code="D03" title="Aprovações de compra" subtitle="Quem pede não aprova o próprio pedido. Aprovação por administrador." />
      <DataTable rows={rows} cols={[
        { h: "Pedido", cell: (o) => o.number }, { h: "Solicitante", cell: (o) => ctx.db.profiles.find((x) => x.id === o.requestedBy)?.name }, { h: "Valor", cell: (o) => `${o.currency} ${orderTotal(o).toLocaleString("pt-BR")}`, right: true },
        { h: "", cell: (o) => (
          <span className="flex gap-1">
            <Btn disabled={!ctx.isAdmin || o.requestedBy === ctx.user.id} title={o.requestedBy === ctx.user.id ? "Você não aprova o próprio pedido" : ""} onClick={() => act((db) => decideOrder(db, o.id, true, ctx.user.id), { ok: "Aprovado.", go: p(to("/compras/pedidos/:id", { id: o.id })) })}>Aprovar</Btn>
            <ReasonButton label="Rejeitar" variant="danger" disabled={!ctx.isAdmin || o.requestedBy === ctx.user.id} onSubmit={(r) => act((db) => decideOrder(db, o.id, false, ctx.user.id, r), { ok: "Rejeitado.", go: p(`/compras/pedidos/novo?editar=${o.id}`) })} />
          </span>) },
      ]} onRow={(o) => p(to("/compras/pedidos/:id", { id: o.id }))} empty={<Empty text="Nenhum pedido aguardando aprovação." />} />
    </>
  );
}

// ---- D04 ----
function D04() {
  const ctx = useCtx();
  const { id } = useParams();
  const act = useAct();
  const o = ctx.db.orders.find((x) => x.id === id && ctx.companyIds.includes(x.companyId));
  if (!o) return <Empty text="Pedido não encontrado." action={<LinkBtn to={p("/compras/pedidos")}>Voltar</LinkBtn>} />;
  const edit = o.status === "rascunho" || o.status === "rejeitado";
  return (
    <>
      <PageHeader code="D04" title={`Pedido ${o.number}`} subtitle={<StatusBadge s={o.status} />} actions={<>
        {edit && <LinkBtn to={p(`/compras/pedidos/novo?editar=${o.id}`)}>Editar</LinkBtn>}
        {o.status === "aprovado" && <Btn onClick={() => act((db) => issueOrder(db, o.id, ctx.user.id), { ok: "Emitido ao fornecedor." })} disabled={ctx.readOnly}>Emitir ao fornecedor</Btn>}
        {["aprovado", "emitido", "parcial"].includes(o.status) && <><LinkBtn to={p(`/importacoes/novo?pedido=${o.id}`)}>Abrir importação</LinkBtn><LinkBtn variant="primary" to={p(`/estoque/entradas/nova?pedido=${o.id}`)}>Receber</LinkBtn></>}
        {o.status === "parcial" && ctx.isAdmin && <ConfirmButton label="Encerrar com pendência" message="Encerrar o pedido mesmo com itens pendentes?" onConfirm={() => act((db) => closeOrderWithPending(db, o.id, ctx.user.id), { ok: "Pedido encerrado." })} />}
        {!["recebido", "encerrado", "cancelado"].includes(o.status) && <ConfirmButton label="Cancelar pedido" message="Cancelar este pedido?" onConfirm={() => act((db) => cancelOrder(db, o.id, ctx.user.id), { ok: "Pedido cancelado.", go: p("/compras/pedidos") })} disabled={ctx.readOnly} />}
      </>} />
      <Card><KV items={[["Fornecedor", supplierName(ctx.db, o.supplierId)], ["Moeda", o.currency], ["Solicitante", ctx.db.profiles.find((x) => x.id === o.requestedBy)?.name], ["Aprovado por", ctx.db.profiles.find((x) => x.id === o.approvedBy)?.name], ["Total", `${o.currency} ${orderTotal(o).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`], ["Motivo da rejeição", o.rejectReason], ["Responsável", ctx.db.profiles.find((x) => x.id === o.responsibleId)?.name], ["Demanda no Argos e e-mail", ctx.db.events.some((e) => e.idempotencyKey === `demanda-pedido:${o.id}`) ? "Na fila: a integração ainda não está ligada, nada foi enviado" : "—"]]} /></Card>
      <Card title="Itens (recebido × pendente)" className="mt-3">
        <DataTable rows={o.items} cols={[{ h: "Produto", cell: (i) => ctx.db.products.find((x) => x.id === i.productId)?.name }, { h: "Pedido", cell: (i) => i.qty, right: true }, { h: "Recebido", cell: (i) => i.received, right: true }, { h: "Pendente", cell: (i) => Math.max(0, i.qty - i.received), right: true }, { h: "Preço", cell: (i) => i.unitPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2 }), right: true }]} />
      </Card>
      <Card title="Entradas vinculadas" className="mt-3">
        <DataTable rows={ctx.db.inbounds.filter((i) => i.orderId === o.id)} cols={[{ h: "Entrada", cell: (i) => i.number }, { h: "Situação", cell: (i) => <StatusBadge s={i.status} /> }]} onRow={(i) => p(to("/estoque/entradas/:id", { id: i.id }))} empty={<p className="text-sm text-slate-500">Nenhuma entrada ainda.</p>} />
      </Card>
    </>
  );
}

// ---- D05 ----
function D05() {
  const ctx = useCtx();
  const rows = ctx.db.imports.filter((i) => ctx.companyIds.includes(i.companyId));
  return (
    <>
      <PageHeader code="D05" title="Processos de importação" actions={!ctx.readOnly && ctx.can("financeiro", "criar") ? <LinkBtn variant="primary" to={p("/importacoes/novo")}>Novo processo</LinkBtn> : undefined} />
      <DataTable rows={rows} cols={[
        { h: "Referência", cell: (i) => i.reference || i.invoiceNo }, { h: "Invoice", cell: (i) => i.invoiceNo }, { h: "Fornecedor", cell: (i) => supplierName(ctx.db, i.supplierId) }, { h: "Situação", cell: (i) => <StatusBadge s={i.status} /> },
        { h: "Moeda", cell: (i) => i.currency }, { h: "Data", cell: (i) => i.date || i.eta },
      ]} onRow={(i) => p(to("/importacoes/:id", { id: i.id }))} empty={<Empty text="Nenhum processo de importação." />} />
    </>
  );
}

// ---- D07 ----
function D07() {
  const ctx = useCtx();
  const { id } = useParams();
  const imp = ctx.db.imports.find((i) => i.id === id && ctx.companyIds.includes(i.companyId));
  if (!imp) return <Empty text="Processo não encontrado." action={<LinkBtn to={p("/importacoes")}>Voltar</LinkBtn>} />;
  const inbs = ctx.db.inbounds.filter((i) => i.importId === imp.id);
  const landed = landedCost(imp);
  return (
    <>
      <PageHeader code="D07" title={`Importação ${imp.reference || imp.invoiceNo}`} subtitle={<StatusBadge s={imp.rateioClosed ? "lançada" : "rascunho"} />} actions={<>
        {!imp.rateioClosed && ctx.seeCost && !ctx.readOnly && <LinkBtn variant="primary" to={p(to("/importacoes/:id/editar", { id: imp.id }))}>Editar e lançar</LinkBtn>}
        <LinkBtn to={p(to("/importacoes/:id/documentos", { id: imp.id }))}>Documentos</LinkBtn>
        <LinkBtn to={p("/importacoes")}>Voltar</LinkBtn>
      </>} />
      <Card title="Resumo"><KV items={[["Invoice", imp.invoiceNo], ["Fornecedor", supplierName(ctx.db, imp.supplierId)], ["Moeda / câmbio pago", `${imp.currency} / ${imp.fx.toLocaleString("pt-BR", { maximumFractionDigits: 6 })}`], ["Empresa de desembaraço", imp.broker || "—"], ["Incoterm / modal", `${imp.incoterm || "—"} / ${imp.modal || "—"}`], ["Custo real total", ctx.seeCost && landed.total ? brl(landed.total) : "—"]]} /></Card>
      <Card title="Entradas geradas (falta bipar as séries nas que estiverem em conferência)" className="mt-3">
        <DataTable rows={inbs} cols={[{ h: "Entrada", cell: (i) => i.number }, { h: "Lidas / esperadas", cell: (i) => { const s = conferenceSummary(ctx.db, i); return s.expected ? `${s.read} / ${s.expected}` : "sem série"; }, right: true }, { h: "Situação", cell: (i) => <StatusBadge s={i.status} /> }]} onRow={(i) => p(to(i.status === "fechada" ? "/estoque/entradas/:id" : "/estoque/entradas/:id/conferencia", { id: i.id }))} empty={<p className="text-sm text-slate-500">Nenhuma entrada ainda.</p>} />
      </Card>
    </>
  );
}

// ---- D09 ----
function D09() {
  const ctx = useCtx();
  const { id } = useParams();
  const act = useAct();
  const imp = ctx.db.imports.find((i) => i.id === id && ctx.companyIds.includes(i.companyId));
  const [type, setType] = useState("invoice");
  const [name, setName] = useState("");
  if (!imp) return <Empty text="Processo não encontrado." />;
  return (
    <>
      <PageHeader code="D09" title="Documentos da importação" subtitle="Invoice, packing list, DI/DUIMP, notas e comprovantes. No Supabase, arquivos privados com link temporário; aqui só os dados do documento." actions={<LinkBtn to={p(to("/importacoes/:id", { id: imp.id }))}>Voltar</LinkBtn>} />
      <Card title="Anexar">
        <div className="flex flex-wrap gap-2">
          <Select className="w-44" value={type} onChange={(e) => setType(e.target.value)}>{["invoice", "packing list", "DI/DUIMP", "nota", "comprovante"].map((t) => <option key={t}>{t}</option>)}</Select>
          <Input className="w-64" placeholder="Nome do arquivo" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="inline-flex cursor-pointer items-center rounded-md border border-slate-300 px-3 py-2 text-sm">Escolher arquivo<input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setName(f.name); }} /></label>
          <Btn disabled={!name.trim() || ctx.readOnly} onClick={() => act((db) => { db.imports.find((x) => x.id === imp.id)!.documents.push({ name: name.trim(), type, at: new Date().toISOString(), by: ctx.user.id }); }, { ok: "Documento anexado.", then: () => setName("") })}>Anexar</Btn>
        </div>
      </Card>
      <Card title="Documentos" className="mt-3">
        <DataTable rows={imp.documents} cols={[{ h: "Documento", cell: (d) => d.name }, { h: "Tipo", cell: (d) => d.type }, { h: "Anexado por", cell: (d) => ctx.db.profiles.find((x) => x.id === d.by)?.name }, { h: "Quando", cell: (d) => dt(d.at) }, { h: "", cell: (d) => <Btn variant="ghost" onClick={() => act(() => { throw new Error(`Download de "${d.name}" disponível com o armazenamento do Supabase (modo demonstração só guarda os dados).`); })}>Baixar</Btn> }]} empty={<Empty text="Nenhum documento anexado." />} />
      </Card>
    </>
  );
}

export const screens: Record<string, ComponentType> = { D01, D02, D03, D04, D05, D06, D07, D09 };
