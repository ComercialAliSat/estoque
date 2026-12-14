// D06: uma importação em uma tela só (dados, câmbio, notas, custos, resumo do custo real e lançamento no estoque).
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Btn, Card, ConfirmButton, Empty, Field, Input, LinkBtn, PageHeader, Select, Textarea, useAct, useToast } from "../components/ui";
import { audit } from "../domain/core";
import { importProblems, landedCost, newImport, paidRate, postImport, saveImport } from "../domain/importacao";
import { nfeNumber, parseNfeXml } from "../domain/nfe";
import type { ImportCost, ImportNote, ImportProcess } from "../domain/types";
import { brl } from "../format";
import { p, to } from "../routes";
import { useCtx } from "../session";

const uid = () => Math.random().toString(36).slice(2, 10);
const emptyItem = () => ({ productId: "", qty: 1, unitValue: 0, weight: 0 });

/** Campo numérico que aceita ficar vazio enquanto se digita. */
function Num({ value, onChange, label, ...rest }: { value: number; onChange: (v: number) => void; label: string; disabled?: boolean; step?: string; className?: string }) {
  return <Input type="number" min={0} step={rest.step ?? "0.01"} aria-label={label} className={`text-right ${rest.className ?? ""}`} disabled={rest.disabled} value={value || ""} onChange={(e) => onChange(Number(e.target.value))} />;
}

export function D06() {
  const ctx = useCtx();
  const { id } = useParams();
  const [sp] = useSearchParams();
  const order = ctx.db.orders.find((o) => o.id === sp.get("pedido"));
  const saved = id ? ctx.db.imports.find((i) => i.id === id && ctx.companyIds.includes(i.companyId)) : undefined;
  const deps = ctx.db.locations.filter((l) => ctx.company && l.companyId === ctx.company.id && l.type === "deposito" && l.active);
  const [f, setF] = useState<ImportProcess>(() => {
    const base = newImport(ctx.company?.id ?? "");
    if (saved) return { ...base, ...structuredClone(saved), swifts: saved.swifts ?? [], invoices: structuredClone(saved.invoices ?? []), costLines: structuredClone(saved.costLines ?? []) };
    return { ...base, destLocationId: deps[0]?.id, orderId: order?.id, supplierId: order?.supplierId ?? "", currency: order?.currency ?? "USD" };
  });
  const act = useAct();
  const toast = useToast();
  const nav = useNavigate();

  if (!ctx.seeCost) return <Empty text="Somente quem vê custos pode lançar importações." action={<LinkBtn to={p("/importacoes")}>Voltar</LinkBtn>} />;
  if (id && !saved) return <Empty text="Processo não encontrado." action={<LinkBtn to={p("/importacoes")}>Voltar</LinkBtn>} />;
  if (!id && (ctx.readOnly || !ctx.company)) return <Empty text="Escolha uma empresa no topo para abrir uma importação." />;
  if (saved?.rateioClosed) return <Empty text="Esta importação já foi lançada no estoque e não pode mais ser alterada." action={<LinkBtn to={p(to("/importacoes/:id", { id: saved.id }))}>Ver importação</LinkBtn>} />;

  const set = <K extends keyof ImportProcess>(k: K, v: ImportProcess[K]) => setF((x) => ({ ...x, [k]: v }));
  const notes = f.invoices ?? [];
  const costs = f.costLines ?? [];
  const swifts = f.swifts ?? [];
  const patchNote = (nid: string, patch: Partial<ImportNote>) => setF((x) => ({ ...x, invoices: (x.invoices ?? []).map((n) => (n.id === nid ? { ...n, ...patch } : n)) }));
  const patchItem = (n: ImportNote, i: number, patch: Partial<ImportNote["items"][number]>) => patchNote(n.id, { items: n.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const patchCost = (cid: string, patch: Partial<ImportCost>) => set("costLines", costs.map((c) => (c.id === cid ? { ...c, ...patch } : c)));
  const products = ctx.db.products.filter((x) => x.active && x.recordType !== "S");
  const landed = landedCost(f);
  const problems = importProblems(ctx.db, f);
  const noteName = (nid: string) => { const i = notes.findIndex((n) => n.id === nid); return notes[i]?.number ? `Nota ${notes[i].number}` : `Nota ${i + 1}`; };
  const prodName = (pid: string) => ctx.db.products.find((x) => x.id === pid)?.name ?? "—";
  const rate = paidRate(f);

  const readXml = async (n: ImportNote, file: File | undefined) => {
    if (!file) return;
    const r = parseNfeXml(await file.text());
    if (!r) return toast.err("XML inválido: não foi possível ler a chave e os itens.");
    if (r.destCnpj && ctx.company && r.destCnpj !== ctx.company.cnpj.replace(/\D/g, "")) return toast.err("O destinatário da nota não é o CNPJ da empresa atual.");
    patchNote(n.id, {
      nfeKey: r.key, number: r.number,
      items: r.items.map((it) => ({ ...emptyItem(), productId: products.find((x) => x.code === it.code)?.id ?? "", qty: it.qty })),
    });
    toast.ok(`Nota ${r.number} lida: ${r.items.length} item(ns). Informe o valor de cada item conforme a invoice.`);
  };

  const save = () => act((db) => saveImport(db, f, ctx.user.id), { ok: "Rascunho salvo.", go: (i) => p(to("/importacoes/:id", { id: i.id })), then: (i) => setF((x) => ({ ...x, id: i.id })) });
  const post = () => act((db) => postImport(db, f, ctx.user.id), { ok: "Lançado. Agora bipe os números de série em cada entrada.", go: (i) => p(to("/importacoes/:id", { id: i.id })) });
  const discard = () => {
    if (!saved) return nav(p("/importacoes"));
    act((db) => { db.imports = db.imports.filter((x) => x.id !== saved.id); audit(db, ctx.user.id, "importacao.descartada", saved.id, saved.companyId); }, { ok: "Rascunho descartado.", go: p("/importacoes") });
  };

  return (
    <>
      <PageHeader code="D06" title={saved ? `Importação ${saved.reference || saved.invoiceNo}` : "Nova importação"} subtitle="Uma importação pode gerar várias notas fiscais. Ao fechar, cada item entra pelo custo real pago (mercadoria + frete + tributos + despesas) e fica aguardando a leitura das séries." actions={<LinkBtn to={p("/importacoes")}>Importações</LinkBtn>} />
      <Card>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Referência (como você chama esta importação)" className="sm:col-span-2"><Input value={f.reference ?? ""} onChange={(e) => set("reference", e.target.value)} /></Field>
          <Field label="Fornecedor"><Select value={f.supplierId} onChange={(e) => set("supplierId", e.target.value)}><option value="">Escolha…</option>{ctx.db.suppliers.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Nº da invoice"><Input value={f.invoiceNo} onChange={(e) => set("invoiceNo", e.target.value)} /></Field>
          <Field label="Moeda da invoice"><Input value={f.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} /></Field>
          <Field label="Incoterm"><Input value={f.incoterm ?? ""} onChange={(e) => set("incoterm", e.target.value.toUpperCase())} /></Field>
          <Field label="Modal"><Input placeholder="Aéreo, marítimo, courier…" value={f.modal ?? ""} onChange={(e) => set("modal", e.target.value)} /></Field>
          <Field label="Data"><Input type="date" value={f.date ?? ""} onChange={(e) => set("date", e.target.value)} /></Field>
          <Field label="Empresa de desembaraço" className="sm:col-span-2"><Input value={f.broker ?? ""} onChange={(e) => set("broker", e.target.value)} /></Field>
          <Field label="Local de estoque que vai receber" className="sm:col-span-2"><Select value={f.destLocationId ?? ""} onChange={(e) => set("destLocationId", e.target.value || undefined)}><option value="">Escolha…</option>{deps.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
          <Field label="Observações" className="sm:col-span-4"><Textarea rows={2} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></Field>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-[2fr_1fr]">
        <Card title="Câmbio pago ao fornecedor (SWIFT)">
          <p className="mb-2 text-xs text-slate-500">É o que forma o custo real. Lance cada remessa (sinal, saldo…) com a taxa paga: o sistema usa a média ponderada.</p>
          {swifts.length === 0
            ? <Field label={`Câmbio pago (R$ por ${f.currency})`} className="max-w-52"><Num label="Câmbio pago" step="0.0001" value={f.fx} onChange={(v) => set("fx", v)} /></Field>
            : <>
              {swifts.map((s, i) => (
                <div key={i} className="mb-2 flex flex-wrap items-end gap-2">
                  <Field label={`Valor (${f.currency})`}><Num label="Valor da remessa" value={s.amount} onChange={(v) => set("swifts", swifts.map((x, k) => (k === i ? { ...x, amount: v } : x)))} /></Field>
                  <Field label="Taxa paga"><Num label="Taxa da remessa" step="0.0001" value={s.rate} onChange={(v) => set("swifts", swifts.map((x, k) => (k === i ? { ...x, rate: v } : x)))} /></Field>
                  <Btn variant="ghost" onClick={() => set("swifts", swifts.filter((_, k) => k !== i))}>Remover</Btn>
                </div>
              ))}
              <p className="mb-2 text-sm">Câmbio médio: <strong>{rate.toLocaleString("pt-BR", { maximumFractionDigits: 6 })}</strong></p>
            </>}
          <Btn variant="secondary" className="mt-2" onClick={() => set("swifts", [...swifts, { amount: 0, rate: 0 }])}>+ Lançar SWIFT (sinal, saldo…)</Btn>
        </Card>
        <Card title="Câmbio da DI (desembaraço)">
          <p className="mb-2 text-xs text-slate-500">Taxa usada na DI/numerário, base dos impostos. Em branco = igual ao pago.</p>
          <Num label="Câmbio da DI" step="0.0001" value={f.fxDi ?? 0} onChange={(v) => set("fxDi", v || undefined)} />
        </Card>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-700">Notas fiscais desta importação</h2>
        <div className="flex gap-2">{(["venda", "comodato"] as const).map((kind) => <Btn key={kind} variant="secondary" onClick={() => set("invoices", [...notes, { id: uid(), kind, number: "", nfeKey: "", items: [emptyItem()] }])}>+ Nota de {kind}</Btn>)}</div>
      </div>
      {notes.length === 0 && <div className="mt-2"><Empty text="Nenhuma nota ainda. Adicione uma nota de venda e/ou de comodato." /></div>}
      {notes.map((n) => (
        <Card key={n.id} className="mt-2" title={`${noteName(n.id)} · ${n.kind === "venda" ? "Venda" : "Comodato"}`} actions={<Btn variant="ghost" onClick={() => setF((x) => ({ ...x, invoices: notes.filter((y) => y.id !== n.id), costLines: costs.map((c) => (c.noteId === n.id ? { ...c, noteId: "" } : c)) }))}>Remover nota</Btn>}>
          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <Field label="Chave de acesso (bipe o código de barras da DANFE)"><Input className="font-mono" maxLength={54} value={n.nfeKey} onChange={(e) => { const key = e.target.value.replace(/\D/g, "").slice(0, 44); patchNote(n.id, { nfeKey: key, number: nfeNumber(key) || n.number }); }} /></Field>
            <Field label="Nº da nota"><Input value={n.number} onChange={(e) => patchNote(n.id, { number: e.target.value })} /></Field>
          </div>
          <Field label="Ou envie o XML da nota (traz número e itens)" className="mt-2"><input type="file" accept=".xml,text/xml" className="text-sm" onChange={(e) => readXml(n, e.target.files?.[0])} /></Field>
          <div className="mt-3 grid grid-cols-[1fr_90px_130px_100px_auto] gap-2 text-xs text-slate-500"><span>Produto</span><span>Quantidade</span><span>Valor unit. ({f.currency})</span><span>Peso unit. (kg)</span><span /></div>
          {n.items.map((it, i) => (
            <div key={i} className="mt-1 grid grid-cols-[1fr_90px_130px_100px_auto] gap-2">
              <Select aria-label="Produto" value={it.productId} onChange={(e) => patchItem(n, i, { productId: e.target.value, weight: ctx.db.products.find((x) => x.id === e.target.value)?.grossWeight ?? it.weight })}><option value="">Produto…</option>{products.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</Select>
              <Num label="Quantidade" step="1" value={it.qty} onChange={(v) => patchItem(n, i, { qty: v })} />
              <Num label="Valor unitário" value={it.unitValue} onChange={(v) => patchItem(n, i, { unitValue: v })} />
              <Num label="Peso unitário" step="0.001" value={it.weight} onChange={(v) => patchItem(n, i, { weight: v })} />
              <Btn variant="ghost" disabled={n.items.length === 1} onClick={() => patchNote(n.id, { items: n.items.filter((_, k) => k !== i) })}>Remover</Btn>
            </div>
          ))}
          <div className="mt-2 flex gap-2"><Btn variant="secondary" onClick={() => patchNote(n.id, { items: [...n.items, emptyItem()] })}>+ Item</Btn><LinkBtn to={p("/cadastros/produtos/novo")}>Criar produto</LinkBtn></div>
        </Card>
      ))}

      <Card title="Custos da importação" className="mt-3">
        <p className="mb-2 text-xs text-slate-500">Em reais, ou em USD quando foi pago junto com o fornecedor (frete na invoice, tarifa do banco): aí usa o câmbio pago. Custo comum é dividido entre as notas e os itens pelo critério de "Dividir por"; custo de uma nota fica só nela.</p>
        {costs.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-3 text-center text-sm text-slate-500">Nenhum custo lançado.</p>}
        {costs.map((c) => (
          <div key={c.id} className="mb-2 grid gap-2 sm:grid-cols-[1fr_120px_90px_150px_180px_auto]">
            <Input aria-label="Descrição do custo" placeholder="Frete, II, ICMS, desembaraço…" value={c.description} onChange={(e) => patchCost(c.id, { description: e.target.value })} />
            <Num label="Valor do custo" value={c.value} onChange={(v) => patchCost(c.id, { value: v })} />
            <Select aria-label="Moeda do custo" value={c.currency} onChange={(e) => patchCost(c.id, { currency: e.target.value as ImportCost["currency"] })}><option value="BRL">R$</option><option value="USD">{f.currency === "BRL" ? "USD" : f.currency}</option></Select>
            <Select aria-label="Nota do custo" value={c.noteId} onChange={(e) => patchCost(c.id, { noteId: e.target.value })}><option value="">Comum (todas)</option>{notes.map((n) => <option key={n.id} value={n.id}>{noteName(n.id)}</option>)}</Select>
            <Select aria-label="Dividir por" value={c.splitBy} onChange={(e) => patchCost(c.id, { splitBy: e.target.value as ImportCost["splitBy"] })}><option value="valor">Dividir por valor</option><option value="quantidade">Por quantidade</option><option value="peso">Por peso</option></Select>
            <Btn variant="ghost" onClick={() => set("costLines", costs.filter((x) => x.id !== c.id))}>Remover</Btn>
          </div>
        ))}
        <div className="mt-2 flex items-center justify-between gap-2"><Btn variant="secondary" onClick={() => set("costLines", [...costs, { id: uid(), description: "", value: 0, currency: "BRL", noteId: "", splitBy: "valor" }])}>+ Adicionar custo</Btn><span className="text-sm text-slate-600">Total de custos: <strong>{brl(landed.extra)}</strong></span></div>
      </Card>

      <Card title="Resumo do custo real" className="mt-3">
        {landed.lines.length === 0 || landed.total === 0 ? <p className="text-sm text-slate-500">Adicione itens com valor para calcular.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Item</th><th>Nota</th><th className="text-right">Qtd</th><th className="text-right">Mercadoria</th><th className="text-right">Custos</th><th className="text-right">Total</th><th className="text-right">Custo por unidade</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{landed.lines.map((l) => <tr key={`${l.noteId}:${l.index}`}><td className="py-1">{prodName(l.productId)}</td><td>{noteName(l.noteId)}</td><td className="text-right">{l.qty}</td><td className="text-right">{brl(l.value)}</td><td className="text-right">{brl(l.extra)}</td><td className="text-right">{brl(l.total)}</td><td className="text-right font-semibold">{brl(l.unit)}</td></tr>)}</tbody>
              <tfoot className="border-t border-slate-300 font-semibold"><tr><td className="py-1" colSpan={3}>Total</td><td className="text-right">{brl(landed.goods)}</td><td className="text-right">{brl(landed.extra)}</td><td className="text-right">{brl(landed.total)}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-3">
        {problems.length > 0 && <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><strong>Para fechar e lançar no estoque falta:</strong><ul className="list-disc pl-5">{problems.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" onClick={save} disabled={ctx.readOnly}>Salvar rascunho</Btn>
          <ConfirmButton label="Fechar e lançar no estoque" variant="primary" disabled={ctx.readOnly || !ctx.isAdmin || problems.length > 0} message="Cria uma entrada para cada nota com o custo calculado. Depois disso a importação não pode mais ser alterada; falta só bipar as séries." onConfirm={post} />
          <span className="flex-1" />
          <ConfirmButton label="Descartar" message="Descartar este rascunho?" onConfirm={discard} disabled={ctx.readOnly} />
        </div>
      </Card>
    </>
  );
}
