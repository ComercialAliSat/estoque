import { useState, type ComponentType } from "react";
import { Btn, Card, ConfirmButton, DataTable, ExportBar, Field, Input, LinkBtn, Modal, PageHeader, Select, useAct, type Col } from "../components/ui";
import { p } from "../routes";
import { UFS, addDifalRule, currentDifal, loadAssetTable, loadDifalTable, saveAssetRow, today } from "../domain/politicas";
import type { AssetTaxRow, DifalRule } from "../domain/types";
import { useCtx } from "../session";

const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%`;
const date = (d: string) => d.split("-").reverse().join("/");
const cfopText = (c: string) => `${c[0]}.${c.slice(1)}`;

// ---- C17 ----
function C17() {
  const ctx = useCtx();
  const act = useAct();
  const [edit, setEdit] = useState<Omit<DifalRule, "id"> | null>(null);
  const [history, setHistory] = useState(false);
  const locked = ctx.readOnly || !ctx.can("fiscal", "criar");
  const current = UFS.map((uf) => currentDifal(ctx.db, uf)).filter((r): r is DifalRule => !!r);
  const all = [...ctx.db.difalRules].sort((a, b) => a.uf.localeCompare(b.uf) || b.validFrom.localeCompare(a.validFrom));
  const cols: Col<DifalRule>[] = [
    { h: "UF destino", cell: (r) => r.uf, export: (r) => r.uf }, { h: "Faixa", cell: (r) => r.band, export: (r) => r.band },
    { h: "Percentual", cell: (r) => pct(r.rate), right: true, export: (r) => r.rate }, { h: "FCP", cell: (r) => pct(r.fcp), right: true, export: (r) => r.fcp },
    { h: "Vigente desde", cell: (r) => date(r.validFrom), export: (r) => date(r.validFrom) },
    { h: "Ações", cell: (r) => <Btn variant="ghost" disabled={locked} onClick={() => setEdit({ uf: r.uf, band: r.band, rate: r.rate, fcp: r.fcp, validFrom: today() })}>Alterar</Btn> },
  ];
  return (
    <>
      <PageHeader code="C17" title="Política DIFAL" subtitle="Diferencial de alíquota nas vendas a não contribuintes de ICMS. Origem fixa: RS. Alterações criam um novo registro; o histórico é preservado." actions={<><LinkBtn to={p("/cadastros/tributacao")}>Voltar à tributação</LinkBtn><ExportBar name="difal" rows={history ? all : current} cols={cols.slice(0, 5)} /><Btn variant="secondary" onClick={() => setHistory(!history)}>{history ? "Ver só vigentes" : "Ver histórico"}</Btn></>} />
      {ctx.db.difalRules.length === 0 && <Card className="mb-3"><p className="mb-2 text-sm">Nenhum registro ainda.</p><ConfirmButton variant="primary" label="Carregar a política enviada" message="Gravar as 27 UFs da política DIFAL (vigência 13/05/2026)?" disabled={locked} onConfirm={() => act((db) => loadDifalTable(db, ctx.user.id), { ok: "Política DIFAL carregada." })} /></Card>}
      <DataTable rows={history ? all : current} cols={cols} />
      {edit && (
        <Modal title={`Novo registro: ${edit.uf}`} onClose={() => setEdit(null)}>
          <div className="grid gap-3">
            <Field label="Faixa"><Select value={edit.band} onChange={(e) => setEdit({ ...edit, band: e.target.value })}>{["Padrão", "Vizinhos", "NE Pesado", "Interna"].map((b) => <option key={b}>{b}</option>)}</Select></Field>
            <Field label="Percentual (%)"><Input type="number" min={0} max={100} step="0.01" value={edit.rate} onChange={(e) => setEdit({ ...edit, rate: Number(e.target.value) })} /></Field>
            <Field label="FCP (%)"><Input type="number" min={0} max={100} step="0.01" value={edit.fcp} onChange={(e) => setEdit({ ...edit, fcp: Number(e.target.value) })} /></Field>
            <Field label="Vigente desde"><Input type="date" value={edit.validFrom} onChange={(e) => setEdit({ ...edit, validFrom: e.target.value })} /></Field>
          </div>
          <div className="mt-4 flex justify-end gap-2"><Btn variant="secondary" onClick={() => setEdit(null)}>Cancelar</Btn><Btn onClick={() => { const r = act((db) => addDifalRule(db, edit, ctx.user.id), { ok: "Novo registro salvo." }); if (r.ok) setEdit(null); }}>Salvar</Btn></div>
        </Modal>
      )}
    </>
  );
}

// ---- C18 ----
function C18() {
  const ctx = useCtx();
  const act = useAct();
  const [edit, setEdit] = useState<AssetTaxRow | null>(null);
  const locked = ctx.readOnly || !ctx.can("fiscal", "editar");
  const cols: Col<AssetTaxRow>[] = [
    { h: "UF destino", cell: (r) => r.uf, export: (r) => r.uf },
    { h: "Alíquota ICMS", cell: (r) => pct(r.icms), right: true, export: (r) => r.icms }, { h: "Redução de base", cell: (r) => pct(r.reduction), right: true, export: (r) => r.reduction },
    { h: "Situação tributária", cell: (r) => r.cst, export: (r) => r.cst },
    { h: "CFOP", cell: (r) => `${cfopText(r.cfop)} - Venda de bem do ativo imobilizado`, export: (r) => r.cfop },
    { h: "Ações", cell: (r) => <Btn variant="ghost" disabled={locked} onClick={() => setEdit({ ...r })}>Editar</Btn> },
  ];
  return (
    <>
      <PageHeader code="C18" title="Tributação do ativo imobilizado" subtitle="Tabela de consulta. Na venda de imobilizado vale a regra CST 41, CFOP 5551 (no RS) ou 6551 (fora), sem tributos." actions={<><LinkBtn to={p("/cadastros/tributacao")}>Voltar à tributação</LinkBtn><ExportBar name="ativo-imobilizado" rows={ctx.db.assetTaxRows} cols={cols.slice(0, 5)} /></>} />
      {ctx.db.assetTaxRows.length === 0 && <Card className="mb-3"><p className="mb-2 text-sm">Nenhum registro ainda.</p><ConfirmButton variant="primary" label="Carregar a tabela enviada" message="Gravar as 28 linhas do convênio padrão (27 UFs e exterior)?" disabled={ctx.readOnly || !ctx.can("fiscal", "criar")} onConfirm={() => act((db) => loadAssetTable(db, ctx.user.id), { ok: "Tabela carregada." })} /></Card>}
      <DataTable rows={ctx.db.assetTaxRows} cols={cols} />
      {edit && (
        <Modal title={`Ativo imobilizado: ${edit.uf}`} onClose={() => setEdit(null)}>
          <div className="grid gap-3">
            <Field label="Alíquota ICMS (%)"><Input type="number" min={0} max={100} step="0.01" value={edit.icms} onChange={(e) => setEdit({ ...edit, icms: Number(e.target.value) })} /></Field>
            <Field label="Redução de base (%)"><Input type="number" min={0} max={100} step="0.01" value={edit.reduction} onChange={(e) => setEdit({ ...edit, reduction: Number(e.target.value) })} /></Field>
            <Field label="Situação tributária"><Input value={edit.cst} onChange={(e) => setEdit({ ...edit, cst: e.target.value })} /></Field>
            <Field label="CFOP"><Input value={edit.cfop} maxLength={4} onChange={(e) => setEdit({ ...edit, cfop: e.target.value.replace(/\D/g, "") })} /></Field>
          </div>
          <div className="mt-4 flex justify-end gap-2"><Btn variant="secondary" onClick={() => setEdit(null)}>Cancelar</Btn><Btn onClick={() => { const r = act((db) => saveAssetRow(db, edit, ctx.user.id), { ok: "Linha salva." }); if (r.ok) setEdit(null); }}>Salvar</Btn></div>
        </Modal>
      )}
    </>
  );
}

export const politicaScreens: Record<string, ComponentType> = { C17, C18 };
