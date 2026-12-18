import { useState, type ComponentType } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Btn, Card, ConfirmButton, DataTable, ExportBar, Field, Input, LinkBtn, Modal, PageHeader, Select,
  StatusBadge, Textarea, useAct, type Col,
} from "../components/ui";
import { audit, nextId } from "../domain/core";
import { pickTaxType, previewTaxes } from "../domain/fiscal";
import type { LocationType, Service, Supplier, TaxType } from "../domain/types";
import { brl } from "../format";
import { p, to } from "../routes";
import { useCtx } from "../session";
import { politicaScreens } from "./politicas";
import { productScreens } from "./produtos";



// ---- C08 / C09 ----
function C08() {
  const ctx = useCtx();
  const cols: Col<Supplier>[] = [
    { h: "Nome", cell: (r) => r.name, export: (r) => r.name }, { h: "País", cell: (r) => r.country, export: (r) => r.country },
    { h: "Documento", cell: (r) => r.document, export: (r) => r.document }, { h: "Moeda", cell: (r) => r.currency, export: (r) => r.currency }, { h: "Prazo", cell: (r) => r.terms },
  ];
  return (
    <>
      <PageHeader code="C08" title="Fornecedores" actions={<><ExportBar name="fornecedores" rows={ctx.db.suppliers} cols={cols} />{ctx.can("estoque", "criar") && !ctx.readOnly && <LinkBtn variant="primary" to={p("/cadastros/fornecedores/novo")}>Novo fornecedor</LinkBtn>}</>} />
      <DataTable rows={ctx.db.suppliers} cols={cols} onRow={(r) => p(to("/cadastros/fornecedores/:id", { id: r.id }))} />
    </>
  );
}
function C09() {
  const ctx = useCtx();
  const { id } = useParams();
  const act = useAct();
  const nav = useNavigate();
  const cur = id ? ctx.db.suppliers.find((s) => s.id === id) : undefined;
  const [f, setF] = useState<Supplier>(cur ?? { id: "", name: "", country: "BR", document: "", currency: "BRL", terms: "", active: true });
  const save = () => act((db) => {
    if (!f.name.trim()) throw new Error("Informe o nome.");
    if (f.country === "BR" && f.document.replace(/\D/g, "").length !== 14) throw new Error("CNPJ válido (14 dígitos) é obrigatório para fornecedor do Brasil.");
    if (f.country !== "BR" && !f.document.trim()) throw new Error("Informe a identificação estrangeira.");
    if (f.id) { Object.assign(db.suppliers.find((s) => s.id === f.id)!, f); audit(db, ctx.user.id, "fornecedor.editado", f.id); }
    else db.suppliers.push({ ...f, id: nextId(db, "for") });
  }, { ok: "Fornecedor salvo.", go: p("/cadastros/fornecedores") });
  return (
    <>
      <PageHeader code="C09" title={cur ? cur.name : "Novo fornecedor"} actions={cur ? <LinkBtn to={p("/compras/pedidos/novo")}>Novo pedido</LinkBtn> : undefined} />
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="País"><Select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value as Supplier["country"], currency: e.target.value === "BR" ? "BRL" : "USD" })}><option value="BR">Brasil</option><option value="CN">China</option><option value="OUTRO">Outro</option></Select></Field>
          <Field label={f.country === "BR" ? "CNPJ" : "Identificação estrangeira"}><Input value={f.document} onChange={(e) => setF({ ...f, document: e.target.value })} /></Field>
          <Field label="Moeda"><Input value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} /></Field>
          <Field label="Prazo / condições de garantia e RMA" className="sm:col-span-2"><Textarea rows={2} value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex gap-2"><Btn onClick={save} disabled={ctx.readOnly || !ctx.can("estoque", "editar")}>Salvar</Btn><Btn variant="secondary" onClick={() => nav(p("/cadastros/fornecedores"))}>Cancelar</Btn></div>
      </Card>
    </>
  );
}

// ---- C10 / C11 ----
function C10() {
  const ctx = useCtx();
  const rows = ctx.db.locations.filter((l) => ctx.companyIds.includes(l.companyId));
  return (
    <>
      <PageHeader code="C10" title="Locais de estoque" actions={ctx.can("estoque", "criar") && !ctx.readOnly ? <LinkBtn variant="primary" to={p("/cadastros/locais/novo")}>Novo local</LinkBtn> : undefined} />
      <DataTable rows={rows} cols={[
        { h: "Nome", cell: (r) => r.name }, { h: "Tipo", cell: (r) => r.type }, { h: "Empresa", cell: (r) => ctx.db.companies.find((c) => c.id === r.companyId)?.name },
        { h: "Itens", cell: (r) => ctx.db.serials.filter((s) => s.locationId === r.id).length, right: true }, { h: "Situação", cell: (r) => <StatusBadge s={r.active ? "ativo" : "inativo"} /> },
      ]} onRow={(r) => p(to("/cadastros/locais/:id", { id: r.id }))} />
    </>
  );
}
function C11() {
  const ctx = useCtx();
  const { id } = useParams();
  const act = useAct();
  const nav = useNavigate();
  const cur = id ? ctx.db.locations.find((l) => l.id === id) : undefined;
  const [f, setF] = useState({ name: cur?.name ?? "", type: (cur?.type ?? "deposito") as LocationType, responsible: cur?.responsible ?? "", active: cur?.active ?? true });
  const items = cur ? ctx.db.serials.filter((s) => s.locationId === cur.id) : [];
  const save = () => act((db) => {
    if (!f.name.trim()) throw new Error("Informe o nome do local.");
    if (cur) {
      const l = db.locations.find((x) => x.id === cur.id)!;
      if (!f.active && db.serials.some((s) => s.locationId === l.id)) throw new Error("Local só é inativado se estiver sem itens.");
      Object.assign(l, f);
    } else {
      if (!ctx.company) throw new Error("Escolha uma empresa.");
      db.locations.push({ id: nextId(db, "loc"), companyId: ctx.company.id, ...f });
    }
  }, { ok: "Local salvo.", go: p("/cadastros/locais") });
  return (
    <>
      <PageHeader code="C11" title={cur ? cur.name : "Novo local"} actions={cur ? <><LinkBtn to={p("/estoque/etiquetas")}>Imprimir etiqueta do local</LinkBtn><LinkBtn to={p("/estoque/posicao")}>Ver itens</LinkBtn></> : undefined} />
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Tipo"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as LocationType })}>{["deposito", "transito", "tecnico", "cliente", "manutencao", "quarentena"].map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Responsável"><Input value={f.responsible} onChange={(e) => setF({ ...f, responsible: e.target.value })} /></Field>
          <label className="flex items-end gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Ativo</label>
        </div>
        <p className="mt-3 text-xs text-slate-500">O local não define o dono do item. Técnico terceiro (N3) existe como local, sem login.</p>
        <div className="mt-4 flex gap-2"><Btn onClick={save} disabled={ctx.readOnly || !ctx.can("estoque", "editar")}>Salvar</Btn><Btn variant="secondary" onClick={() => nav(p("/cadastros/locais"))}>Cancelar</Btn></div>
      </Card>
      {cur && <Card title={`Itens neste local (${items.length})`} className="mt-3"><DataTable rows={items.slice(0, 50)} cols={[{ h: "Série", cell: (s) => s.serial }, { h: "Situação", cell: (s) => <StatusBadge s={s.commercial} /> }]} onRow={(s) => p(to("/estoque/equipamentos/:id", { id: s.id }))} empty={<p className="text-sm text-slate-500">Sem itens.</p>} /></Card>}
    </>
  );
}

// ---- C12 / C13 ----
function C12() {
  const ctx = useCtx();
  const nav = useNavigate();
  const act = useAct();
  const rows = ctx.db.taxTypes.filter((t) => ctx.companyIds.includes(t.companyId));
  return (
    <>
      <PageHeader code="C12" title="Tipos de tributação" subtitle="Regras fiscais são dados editáveis; nada fixo no código. Os tipos de exemplo vêm com alíquota zero e precisam ser validados pelo Fiscal/contador." actions={<><LinkBtn to={p("/cadastros/difal")}>Política DIFAL</LinkBtn><LinkBtn to={p("/cadastros/ativo-imobilizado")}>Tributação do ativo imobilizado</LinkBtn>{ctx.can("fiscal", "criar") && !ctx.readOnly && <LinkBtn variant="primary" to={p("/cadastros/tributacao/novo")}>Novo tipo</LinkBtn>}</>} />
      <DataTable rows={rows} cols={[
        { h: "Nome", cell: (r) => r.name }, { h: "Empresa", cell: (r) => ctx.db.companies.find((c) => c.id === r.companyId)?.name }, { h: "Operação", cell: (r) => r.operation },
        { h: "UF origem → destino", cell: (r) => `${r.ufFrom} → ${r.ufTo}` }, { h: "Versão", cell: (r) => r.version, right: true }, { h: "Situação", cell: (r) => <StatusBadge s={r.active ? "ativo" : "inativo"} /> },
        { h: "", cell: (r) => <Btn variant="ghost" disabled={ctx.readOnly || !ctx.can("fiscal", "criar")} onClick={() => act((db) => { const id = nextId(db, "tax"); db.taxTypes.push({ ...r, id, name: `${r.name} (cópia)`, version: 1 }); return id; }, { go: (id) => p(to("/cadastros/tributacao/:id", { id })) })}>Duplicar</Btn> },
      ]} onRow={(r) => p(to("/cadastros/tributacao/:id", { id: r.id }))} />
      <div className="mt-3"><Btn variant="ghost" onClick={() => nav(p("/cadastros/tributacao/produtos"))}>CFOP e NCM por produto →</Btn></div>
    </>
  );
}

function C13() {
  const ctx = useCtx();
  const { id } = useParams();
  const act = useAct();
  const nav = useNavigate();
  const cur = id ? ctx.db.taxTypes.find((t) => t.id === id) : undefined;
  const [f, setF] = useState<TaxType>(cur ?? { id: "", companyId: ctx.company?.id ?? "", name: "", operation: "venda", ufFrom: "*", ufTo: "*", taxpayer: "qualquer", partnerFinancier: false, cfop: "", cst: "", icms: 0, ipi: 0, pis: 0, cofins: 0, message: "", version: 1, active: true });
  const [ex, setEx] = useState({ qty: 1, unit: 1000 });
  const prev = previewTaxes(f, [{ qty: ex.qty, unitValue: ex.unit }]);
  const n = (k: "icms" | "ipi" | "pis" | "cofins") => <Field label={`${k.toUpperCase()} (%)`}><Input type="number" step="0.01" min={0} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} /></Field>;
  const save = () => act((db) => {
    if (!f.name.trim()) throw new Error("Informe o nome.");
    if (f.cfop && !/^\d{4}$/.test(f.cfop)) throw new Error("CFOP deve ter 4 dígitos.");
    if (cur) {
      audit(db, ctx.user.id, "tributacao.nova_versao", cur.id, cur.companyId, `v${cur.version} → v${cur.version + 1}`);
      Object.assign(db.taxTypes.find((t) => t.id === cur.id)!, f, { version: cur.version + 1 });
    } else db.taxTypes.push({ ...f, id: nextId(db, "tax"), companyId: ctx.company!.id });
  }, { ok: "Tipo de tributação salvo (nova versão).", go: p("/cadastros/tributacao") });
  const sel = pickTaxType(ctx.db, { companyId: f.companyId, operation: f.operation, ufFrom: f.ufFrom === "*" ? "RS" : f.ufFrom, ufTo: f.ufTo === "*" ? "SP" : f.ufTo, taxpayer: f.taxpayer === "sim" });
  return (
    <>
      <PageHeader code="C13" title={cur ? `Editor: ${cur.name}` : "Novo tipo de tributação"} subtitle="A regra mais específica vence (RN-017). Fiscal ou contador valida antes de ativar." />
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nome"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Operação"><Select value={f.operation} onChange={(e) => setF({ ...f, operation: e.target.value as TaxType["operation"] })}>{["venda", "comodato", "remessa", "retorno", "devolucao", "transferencia", "perda"].map((o) => <option key={o}>{o}</option>)}</Select></Field>
          <Field label="Contribuinte"><Select value={f.taxpayer} onChange={(e) => setF({ ...f, taxpayer: e.target.value as TaxType["taxpayer"] })}><option value="qualquer">Qualquer</option><option value="sim">Sim</option><option value="nao">Não</option></Select></Field>
          <Field label="UF origem (* = qualquer)"><Input value={f.ufFrom} onChange={(e) => setF({ ...f, ufFrom: e.target.value.toUpperCase() })} /></Field>
          <Field label="UF destino (* = qualquer)"><Input value={f.ufTo} onChange={(e) => setF({ ...f, ufTo: e.target.value.toUpperCase() })} /></Field>
          <label className="flex items-end gap-2 text-sm"><input type="checkbox" checked={f.partnerFinancier} onChange={(e) => setF({ ...f, partnerFinancier: e.target.checked })} /> Venda por financeira parceira</label>
          <Field label="CFOP"><Input value={f.cfop} maxLength={4} onChange={(e) => setF({ ...f, cfop: e.target.value })} /></Field>
          <Field label="CST/CSOSN"><Input value={f.cst} onChange={(e) => setF({ ...f, cst: e.target.value })} /></Field>
          <div />
          {n("icms")}{n("ipi")}{n("pis")}{n("cofins")}
          <Field label="Mensagem da nota" className="sm:col-span-3"><Textarea rows={2} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        </div>
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
          <strong>Simular com exemplo</strong>
          <div className="my-2 flex gap-2"><Input type="number" className="w-24" value={ex.qty} onChange={(e) => setEx({ ...ex, qty: Number(e.target.value) })} aria-label="Quantidade" /><Input type="number" className="w-32" value={ex.unit} onChange={(e) => setEx({ ...ex, unit: Number(e.target.value) })} aria-label="Valor unitário" /></div>
          <p>Base {brl(prev.base)} · {prev.lines.map((l) => `${l.name} ${brl(l.value)}`).join(" · ")} · <strong>Total de impostos {brl(prev.total)}</strong></p>
          <p className="mt-1 text-xs text-slate-500">Neste exemplo (operação {f.operation}, RS → SP) a regra escolhida seria: {sel ? sel.name : "nenhuma regra ativa encontrada"}.</p>
        </div>
        <div className="mt-4 flex gap-2"><Btn onClick={save} disabled={ctx.readOnly || !ctx.can("fiscal", cur ? "editar" : "criar")}>Salvar</Btn><Btn variant="secondary" onClick={() => nav(p("/cadastros/tributacao"))}>Cancelar</Btn></div>
      </Card>
    </>
  );
}

// ---- C14 ----
function C14() {
  const ctx = useCtx();
  const act = useAct();
  const UFS = ["RS", "SC", "PR", "SP", "RJ", "MG"];
  const [draft, setDraft] = useState<Record<string, { ncm: string; cfop: string }>>({});
  const [copyFrom, setCopyFrom] = useState("RS");
  const [copyTo, setCopyTo] = useState("SC");
  const key = (pid: string, uf: string) => `${pid}|${uf}`;
  const val = (pid: string, uf: string) => draft[key(pid, uf)] ?? ctx.db.productTax.find((x) => x.productId === pid && x.uf === uf) ?? { ncm: ctx.db.products.find((x) => x.id === pid)?.ncm ?? "", cfop: "" };
  const edit = (pid: string, uf: string, patch: Partial<{ ncm: string; cfop: string }>) => setDraft({ ...draft, [key(pid, uf)]: { ...val(pid, uf), ...patch } });
  const copy = () => {
    const d = { ...draft };
    ctx.db.products.forEach((pr) => { const v = val(pr.id, copyFrom); d[key(pr.id, copyTo)] = { ncm: v.ncm, cfop: v.cfop }; });
    setDraft(d);
  };
  const save = () => act((db) => {
    for (const [k, v] of Object.entries(draft)) {
      const [productId, uf] = k.split("|");
      if (v.ncm && !/^\d{8}$/.test(v.ncm)) throw new Error(`NCM deve ter 8 dígitos (${productId}/${uf}).`);
      if (v.cfop && !/^\d{4}$/.test(v.cfop)) throw new Error(`CFOP deve ter 4 dígitos (${productId}/${uf}).`);
      const ex = db.productTax.find((x) => x.productId === productId && x.uf === uf);
      if (ex) Object.assign(ex, v); else db.productTax.push({ productId, uf, ...v });
    }
    audit(db, ctx.user.id, "tributacao.produto_uf", "lote", undefined, `${Object.keys(draft).length} células`);
  }, { ok: "Salvo", then: () => setDraft({}) });
  return (
    <>
      <PageHeader code="C14" title="CFOP e NCM por produto" subtitle="Produto × estado. A alteração vale para notas futuras. Rascunho até salvar." actions={<Btn onClick={save} disabled={Object.keys(draft).length === 0 || ctx.readOnly || !ctx.can("fiscal", "editar")}>Salvar ({Object.keys(draft).length})</Btn>} />
      <div className="mb-3 flex items-end gap-2 text-sm">
        <Field label="Copiar de"><Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>{UFS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
        <Field label="para"><Select value={copyTo} onChange={(e) => setCopyTo(e.target.value)}>{UFS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
        <Btn variant="secondary" onClick={copy}>Copiar (prévia em rascunho)</Btn>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-2 py-2 text-left">Produto</th>{UFS.map((u) => <th key={u} className="px-2 py-2">{u} (NCM / CFOP)</th>)}</tr></thead>
          <tbody>{ctx.db.products.map((pr) => (
            <tr key={pr.id} className="border-t border-slate-100"><td className="px-2 py-1"><a className="text-sky-800 hover:underline" href={p(to("/cadastros/produtos/:id", { id: pr.id }))}>{pr.name}</a></td>
              {UFS.map((u) => { const v = val(pr.id, u); const dirty = !!draft[key(pr.id, u)]; return (
                <td key={u} className={`px-1 py-1 ${dirty ? "bg-amber-50" : ""}`}><div className="flex gap-1"><input aria-label={`NCM ${pr.code} ${u}`} className="w-24 rounded border border-slate-300 px-1" value={v.ncm} maxLength={8} onChange={(e) => edit(pr.id, u, { ncm: e.target.value.replace(/\D/g, "") })} /><input aria-label={`CFOP ${pr.code} ${u}`} className="w-14 rounded border border-slate-300 px-1" value={v.cfop} maxLength={4} onChange={(e) => edit(pr.id, u, { cfop: e.target.value.replace(/\D/g, "") })} /></div></td>
              ); })}
            </tr>))}</tbody></table>
      </div>
    </>
  );
}

// ---- C15 ----
function C15() {
  const ctx = useCtx();
  const act = useAct();
  const [edit, setEdit] = useState<Service | null>(null);
  const blank: Service = { id: "", code: "", name: "", kind: "instalacao", defaultPrice: 0, defaultCost: 0, active: true };
  const cols: Col<Service>[] = [
    { h: "Código", cell: (s) => s.code, export: (s) => s.code }, { h: "Serviço", cell: (s) => s.name, export: (s) => s.name }, { h: "Tipo", cell: (s) => s.kind, export: (s) => s.kind },
    { h: "Valor cobrado padrão", cell: (s) => brl(s.defaultPrice), right: true, export: (s) => s.defaultPrice },
    { h: "Custo padrão", cell: (s) => (ctx.seeCost ? brl(s.defaultCost) : "—"), right: true, export: (s) => (ctx.seeCost ? s.defaultCost : "") },
    { h: "Situação", cell: (s) => <StatusBadge s={s.active ? "ativo" : "inativo"} /> },
    { h: "", cell: (s) => <span className="flex gap-1"><Btn variant="ghost" disabled={ctx.readOnly} onClick={() => setEdit(s)}>Editar</Btn>{s.active && <ConfirmButton label="Desativar" message={`Desativar ${s.name}? Serviço usado em OS nunca é apagado.`} onConfirm={() => act((db) => { db.services.find((x) => x.id === s.id)!.active = false; }, { ok: "Serviço desativado." })} disabled={ctx.readOnly} />}</span> },
  ];
  return (
    <>
      <PageHeader code="C15" title="Serviços" subtitle="Catálogo de serviços (tipo S). Valores padrão são sugestão: a OS pode alterar (J23)." actions={<><ExportBar name="servicos" rows={ctx.db.services} cols={cols} /><Btn onClick={() => setEdit({ ...blank })} disabled={ctx.readOnly || !ctx.can("estoque", "criar")}>Novo serviço</Btn></>} />
      <DataTable rows={ctx.db.services} cols={cols} />
      {edit && (
        <Modal title={edit.id ? "Editar serviço" : "Novo serviço"} onClose={() => setEdit(null)}>
          <div className="grid gap-3">
            <Field label="Código"><Input value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></Field>
            <Field label="Nome"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Tipo"><Select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as Service["kind"] })}><option value="instalacao">Instalação</option><option value="manutencao">Manutenção</option><option value="retirada">Retirada</option><option value="troca">Troca</option><option value="administrativo">Administrativo (desativação)</option></Select></Field>
            <Field label="Valor cobrado padrão"><Input type="number" min={0} step="0.01" value={edit.defaultPrice} onChange={(e) => setEdit({ ...edit, defaultPrice: Number(e.target.value) })} /></Field>
            {ctx.seeCost && <Field label="Custo padrão (técnico e insumos típicos)"><Input type="number" min={0} step="0.01" value={edit.defaultCost} onChange={(e) => setEdit({ ...edit, defaultCost: Number(e.target.value) })} /></Field>}
          </div>
          <div className="mt-4 flex justify-end gap-2"><Btn variant="secondary" onClick={() => setEdit(null)}>Cancelar</Btn><Btn onClick={() => { const e = edit; const r = act((db) => {
            if (!e.code.trim() || !e.name.trim()) throw new Error("Informe código e nome.");
            if (db.services.some((s) => s.code === e.code && s.id !== e.id)) throw new Error("Código já existe.");
            if (e.id) Object.assign(db.services.find((s) => s.id === e.id)!, e); else db.services.push({ ...e, id: nextId(db, "srv") });
          }, { ok: "Serviço salvo." }); if (r.ok) setEdit(null); }}>Salvar</Btn></div>
        </Modal>
      )}
    </>
  );
}

export const screens: Record<string, ComponentType> = { ...politicaScreens, ...productScreens, C08, C09, C10, C11, C12, C13, C14, C15 };
