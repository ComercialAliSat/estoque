// H08 a H10: notas de auditoria (entrada e saída manuais, sem valor fiscal).
import { useState, type ComponentType } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  Badge, Btn, Card, ConfirmButton, DataTable, Empty, ExportBar, Field, Input, KV, LinkBtn, NoPermission, PageHeader, ReadOnlyBanner,
  Select, Textarea, useAct, useToast, type Col,
} from "../components/ui";
import { ProductCombo } from "../components/productPicker";
import { isKit } from "../domain/kits";
import { KitEntry } from "./kitEntry";
import { AUDIT_NOTE_LABEL, AUDIT_REASONS, entryProblem, exitProblem, itemTotals, postAuditNote } from "../domain/adjustments";
import { findSerial, normalizeCode, serialKeyFor } from "../domain/core";
import { parseSerialList } from "../domain/mothercode";
import type { AuditNote, AuditNoteItem, AuditNoteReason, Db } from "../domain/types";
import { brl, dt } from "../format";
import { p, to } from "../routes";
import { useCtx } from "../session";

const prodName = (db: Db, id: string) => db.products.find((x) => x.id === id)?.name ?? "—";
const locName = (db: Db, id: string) => db.locations.find((l) => l.id === id)?.name ?? "—";
const noteSum = (n: { items: AuditNoteItem[] }) =>
  n.items.map(itemTotals).reduce((a, t) => ({ qty: a.qty + t.qty, value: a.value + t.value, tax: a.tax + t.tax }), { qty: 0, value: 0, tax: 0 });

// ---- H08 ----
function H08() {
  const ctx = useCtx();
  if (!ctx.isAdmin) return <NoPermission what="Notas de auditoria são só para administradores." />;
  const rows = ctx.db.auditNotes.filter((n) => ctx.companyIds.includes(n.companyId)).slice().reverse();
  const cols: Col<AuditNote>[] = [
    { h: "Nota", cell: (n) => n.number, export: (n) => n.number },
    { h: "Quando", cell: (n) => dt(n.createdAt), export: (n) => dt(n.createdAt) },
    { h: "Sentido", cell: (n) => <Badge tone={n.direction === "entrada" ? "green" : "amber"}>{n.direction === "entrada" ? "entrada" : "saída"}</Badge>, export: (n) => n.direction },
    { h: "Motivo", cell: (n) => AUDIT_REASONS[n.reason].label, export: (n) => AUDIT_REASONS[n.reason].label },
    { h: "Unidades", cell: (n) => noteSum(n).qty, right: true, export: (n) => noteSum(n).qty },
    { h: "Valor", cell: (n) => brl(noteSum(n).value), right: true, export: (n) => noteSum(n).value },
    { h: "Impostos", cell: (n) => brl(noteSum(n).tax), right: true, export: (n) => noteSum(n).tax },
  ];
  return (
    <>
      <PageHeader code="H08" title="Ajustes de auditoria" subtitle={`Entrada e saída manuais de estoque. ${AUDIT_NOTE_LABEL}.`} actions={<><LinkBtn to={p("/estoque/entradas")}>Voltar às entradas</LinkBtn><ExportBar name="notas-auditoria" rows={rows} cols={cols} />{!ctx.readOnly && <LinkBtn variant="primary" to={p("/estoque/ajustes/novo")}>Nova nota de auditoria</LinkBtn>}</>} />
      <DataTable rows={rows} cols={cols} onRow={(n) => p(to("/estoque/ajustes/:id", { id: n.id }))} empty={<Empty text="Nenhuma nota de auditoria ainda." />} />
    </>
  );
}

// ---- H09 ----
interface Draft { key: string; direction: AuditNote["direction"]; reason: AuditNoteReason; justification: string; locationId: string; items: AuditNoteItem[]; reading: string[] }
const emptyLine = { productId: "", unitCost: "", qty: "", cfop: "", cst: "", icms: "", ipi: "", pis: "", cofins: "" };
const newDraft = (): Draft => ({ key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, direction: "entrada", reason: "saldo_inicial", justification: "", locationId: "", items: [], reading: [] });

function H09() {
  const ctx = useCtx();
  const act = useAct();
  const toast = useToast();
  const [params] = useSearchParams();
  const company = ctx.company;
  const storeKey = `estoque.demo.auditoria.${company?.id ?? ""}`;
  // Rascunho salvo no navegador: recarregar a página não perde o que já foi bipado.
  const [d, setD] = useState<Draft>(() => {
    try {
      const saved = localStorage.getItem(storeKey);
      if (saved) return JSON.parse(saved) as Draft;
    } catch { /* ignora */ }
    return { ...newDraft(), reading: params.get("series")?.split(",").filter(Boolean) ?? [] };
  });
  const [line, setLine] = useState(emptyLine);
  const [code, setCode] = useState("");
  if (!ctx.isAdmin) return <NoPermission what="Notas de auditoria são só para administradores." />;
  if (!company) return <><ReadOnlyBanner /><Empty text="Escolha uma empresa para lançar a nota." /></>;

  const save = (next: Draft) => {
    setD(next);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* segue em memória */ }
  };
  const db = ctx.db;
  const entrada = d.direction === "entrada";
  const product = db.products.find((x) => x.id === line.productId);
  const serialized = !!product?.requiresSerial;
  const kit = !!product && isKit(product);
  const locations = db.locations.filter((l) => l.companyId === company.id && l.active && !["cliente", "transito"].includes(l.type));
  const used = new Set(d.items.flatMap((i) => i.serials));
  const taxTypes = db.taxTypes.filter((t) => t.companyId === company.id && t.active);

  const read = () => {
    const mother = db.motherCodes.find((m) => m.status === "ativo" && m.token === code.trim().toUpperCase());
    const list = mother ? mother.serials : parseSerialList(code).unique;
    const accepted = [...d.reading];
    const refused: string[] = [];
    for (const s of list.map((x) => (line.productId ? serialKeyFor(db, x, line.productId) : normalizeCode(x)))) {
      const known = findSerial(db, s);
      const problem = accepted.includes(s) || used.has(s) ? "já foi lida"
        : entrada ? entryProblem(db, s, company.id, line.productId)
        : exitProblem(db, s, company.id) ?? (known && known.productId !== line.productId ? "é de outro produto" : null);
      if (problem) refused.push(`${s} ${problem}`);
      else accepted.push(s);
    }
    if (refused.length) toast.err(`Recusadas: ${refused.slice(0, 5).join("; ")}.`);
    save({ ...d, reading: accepted });
    setCode("");
  };

  const addItem = () => {
    if (!product) return toast.err("Escolha o produto.");
    const serials = serialized ? d.reading : [];
    const qty = serialized ? serials.length : Number(line.qty);
    if (!(qty > 0)) return toast.err(serialized ? "Leia ao menos uma série." : "Informe a quantidade.");
    if (entrada && line.unitCost === "") return toast.err("Informe o valor unitário.");
    // Na saída com série, o valor é o custo de cada série: uma linha por custo.
    const groups = new Map<number, string[]>();
    if (!entrada && serialized) for (const s of serials) { const c = findSerial(db, s)?.cost ?? 0; groups.set(c, [...(groups.get(c) ?? []), s]); }
    else groups.set(Number(line.unitCost), serials);
    const items = [...groups].map(([unitCost, list]): AuditNoteItem => ({
      productId: product.id, serials: list, qty: serialized ? list.length : qty, unitCost,
      cfop: line.cfop.trim(), cst: line.cst.trim(), icms: Number(line.icms), ipi: Number(line.ipi), pis: Number(line.pis), cofins: Number(line.cofins),
    }));
    save({ ...d, items: [...d.items, ...items], reading: [] });
    setLine({ ...line, productId: "", unitCost: "", qty: "" });
  };

  const applyTaxType = (id: string) => {
    const t = taxTypes.find((x) => x.id === id);
    if (t) setLine({ ...line, cfop: t.cfop, cst: t.cst, icms: String(t.icms), ipi: String(t.ipi), pis: String(t.pis), cofins: String(t.cofins) });
  };
  const total = noteSum(d);
  const reasons = (Object.keys(AUDIT_REASONS) as AuditNoteReason[]).filter((r) => AUDIT_REASONS[r][d.direction]);

  return (
    <>
      <PageHeader code="H09" title="Nova nota de auditoria" subtitle={`${company.name}. ${AUDIT_NOTE_LABEL}.`} actions={<LinkBtn to={p("/estoque/ajustes")}>Voltar</LinkBtn>} />
      <Card title="Dados da nota">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Sentido"><Select value={d.direction} disabled={d.items.length > 0 || d.reading.length > 0} onChange={(e) => { const direction = e.target.value as Draft["direction"]; save({ ...d, direction, reason: direction === "entrada" ? "saldo_inicial" : "acerto" }); }}><option value="entrada">Entrada manual</option><option value="saida">Saída manual</option></Select></Field>
          <Field label="Motivo"><Select value={d.reason} onChange={(e) => save({ ...d, reason: e.target.value as AuditNoteReason })}>{reasons.map((r) => <option key={r} value={r}>{AUDIT_REASONS[r].label}</option>)}</Select></Field>
          <Field label={entrada ? "Local de entrada" : "Local (itens sem série saem daqui)"}><Select value={d.locationId} onChange={(e) => save({ ...d, locationId: e.target.value })}><option value="">Escolha…</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
        </div>
        <Field label="Justificativa" className="mt-3"><Textarea rows={2} value={d.justification} onChange={(e) => save({ ...d, justification: e.target.value })} placeholder="ex.: balanço inicial do depósito" /></Field>
      </Card>

      <Card title="Adicionar item" className="mt-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Produto" className="sm:col-span-2"><ProductCombo ariaLabel="Produto" value={line.productId} disabled={d.reading.length > 0 && !!product} onChange={(productId) => setLine({ ...line, productId })} options={db.products.filter((x) => x.active)} /></Field>
          {!kit && (entrada || !serialized) && <Field label="Valor unitário (R$)"><Input type="number" min={0} step="0.01" value={line.unitCost} onChange={(e) => setLine({ ...line, unitCost: e.target.value })} /></Field>}
          {product && !kit && !serialized && <Field label="Quantidade"><Input type="number" min={1} value={line.qty} onChange={(e) => setLine({ ...line, qty: e.target.value })} /></Field>}
          <Field label="Preencher com um tipo de tributação" className="sm:col-span-2"><Select value="" onChange={(e) => applyTaxType(e.target.value)}><option value="">Digitar à mão</option>{taxTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <Field label="CFOP"><Input value={line.cfop} onChange={(e) => setLine({ ...line, cfop: e.target.value })} /></Field>
          <Field label="CST"><Input value={line.cst} onChange={(e) => setLine({ ...line, cst: e.target.value })} /></Field>
          {(["icms", "ipi", "pis", "cofins"] as const).map((k) => <Field key={k} label={`${k.toUpperCase()} (%)`}><Input type="number" min={0} step="0.01" value={line[k]} onChange={(e) => setLine({ ...line, [k]: e.target.value })} /></Field>)}
        </div>
        {serialized && !kit && (
          <>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); read(); }}>
              <Input autoFocus className="max-w-md font-mono" aria-label="Campo de leitura" placeholder="Bipe a série ou o código-mãe" value={code} onChange={(e) => setCode(e.target.value)} />
              <Btn type="submit" variant="secondary">Ler</Btn>
            </form>
            <p className="mt-2 text-sm">{d.reading.length} série(s) lida(s)</p>
            <div className="mt-1 flex flex-wrap gap-2">{d.reading.map((s) => <Badge key={s} tone="blue">{s} <button aria-label={`Remover ${s}`} onClick={() => save({ ...d, reading: d.reading.filter((x) => x !== s) })}>✕</button></Badge>)}</div>
          </>
        )}
        {kit && entrada && (
          <KitEntry key={product.id} kit={product} companyId={company.id} used={used}
            tax={{ cfop: line.cfop.trim(), cst: line.cst.trim(), icms: Number(line.icms), ipi: Number(line.ipi), pis: Number(line.pis), cofins: Number(line.cofins) }}
            onAdd={(items) => { save({ ...d, items: [...d.items, ...items] }); setLine({ ...line, productId: "" }); }} />
        )}
        {kit && !entrada && <p className="mt-3 text-sm text-amber-800">Kit não sai por nota de auditoria: dê saída nos componentes, ou venda o kit em Saídas.</p>}
        {!kit && <div className="mt-3"><Btn variant="secondary" onClick={addItem} disabled={!product}>Adicionar item à nota</Btn></div>}
      </Card>

      <Card title={`Itens da nota (${total.qty} unidade(s))`} className="mt-3">
        <DataTable rows={d.items.map((it, i) => ({ it, i }))} cols={[
          { h: "Produto", cell: ({ it }) => prodName(db, it.productId) },
          { h: "Séries", cell: ({ it }) => <span className="font-mono text-xs">{it.serials.join(", ") || "sem série"}</span> },
          { h: "Qtd", cell: ({ it }) => itemTotals(it).qty, right: true },
          { h: "Valor unit.", cell: ({ it }) => brl(it.unitCost), right: true },
          { h: "CFOP", cell: ({ it }) => it.cfop || "—" },
          { h: "Impostos", cell: ({ it }) => brl(itemTotals(it).tax), right: true },
          { h: "", cell: ({ i }) => <Btn variant="ghost" onClick={() => save({ ...d, items: d.items.filter((_, n) => n !== i) })}>Remover</Btn> },
        ]} empty={<p className="text-sm text-slate-500">Nenhum item ainda.</p>} />
        <p className="mt-2 text-sm">Valor total: <strong>{brl(total.value)}</strong> · Impostos informados: <strong>{brl(total.tax)}</strong></p>
        <div className="mt-4 flex gap-2">
          <ConfirmButton variant="primary" label="Lançar nota" message={`Lançar ${entrada ? "entrada" : "saída"} de ${total.qty} unidade(s) no estoque? Depois de lançada, a correção é feita com outra nota.`} disabled={d.items.length === 0 || d.reading.length > 0}
            onConfirm={() => act((x) => postAuditNote(x, { companyId: company.id, direction: d.direction, reason: d.reason, justification: d.justification, locationId: d.locationId, items: d.items, idempotencyKey: d.key }, ctx.user.id),
              { ok: "Nota de auditoria lançada.", go: (n) => p(to("/estoque/ajustes/:id", { id: n.id })), then: () => { try { localStorage.removeItem(storeKey); } catch { /* ignora */ } } })} />
          <ConfirmButton variant="secondary" label="Limpar rascunho" message="Apagar tudo o que foi digitado e bipado nesta nota?" onConfirm={() => { save(newDraft()); setLine(emptyLine); }} />
        </div>
        {d.reading.length > 0 && <p className="mt-2 text-xs text-amber-700">Há séries lidas que ainda não entraram na lista: clique em “Adicionar item à nota”.</p>}
      </Card>
    </>
  );
}

// ---- H10 ----
function H10() {
  const ctx = useCtx();
  const { id } = useParams();
  const n = ctx.db.auditNotes.find((x) => x.id === id && ctx.companyIds.includes(x.companyId));
  if (!ctx.isAdmin) return <NoPermission what="Notas de auditoria são só para administradores." />;
  if (!n) return <Empty text="Nota de auditoria não encontrada." action={<LinkBtn to={p("/estoque/ajustes")}>Voltar</LinkBtn>} />;
  const total = noteSum(n);
  return (
    <>
      <PageHeader code="H10" title={`Nota ${n.number}`} subtitle={`${AUDIT_NOTE_LABEL}.`} actions={<><Btn variant="secondary" onClick={() => window.print()}>Imprimir</Btn><LinkBtn to={p("/estoque/ajustes")}>Voltar</LinkBtn></>} />
      <Card><KV items={[["Empresa", ctx.db.companies.find((c) => c.id === n.companyId)?.name], ["Sentido", n.direction === "entrada" ? "Entrada manual" : "Saída manual"], ["Motivo", AUDIT_REASONS[n.reason].label], ["Local", locName(ctx.db, n.locationId)], ["Justificativa", n.justification], ["Lançada por", ctx.db.profiles.find((x) => x.id === n.by)?.name], ["Quando", dt(n.createdAt)], ["Valor total", brl(total.value)], ["Impostos informados", brl(total.tax)]]} /></Card>
      <Card title="Itens" className="mt-3">
        <DataTable rows={n.items} cols={[
          { h: "Produto", cell: (it) => prodName(ctx.db, it.productId) },
          { h: "Séries", cell: (it) => <span className="font-mono text-xs">{it.serials.join(", ") || "sem série"}</span> },
          { h: "Qtd", cell: (it) => itemTotals(it).qty, right: true },
          { h: "Valor unit.", cell: (it) => brl(it.unitCost), right: true },
          { h: "CFOP / CST", cell: (it) => `${it.cfop || "—"} / ${it.cst || "—"}` },
          { h: "ICMS · IPI · PIS · COFINS (%)", cell: (it) => `${it.icms} · ${it.ipi} · ${it.pis} · ${it.cofins}` },
          { h: "Impostos", cell: (it) => brl(itemTotals(it).tax), right: true },
        ]} />
      </Card>
    </>
  );
}

export const auditScreens: Record<string, ComponentType> = { H08, H09, H10 };
