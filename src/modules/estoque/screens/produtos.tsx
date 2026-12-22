// C01 a C04 (produtos) e C16 (grupos, categorias e centros de receita).
import { useState, type ComponentType } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Btn, Card, DataTable, Empty, ExportBar, Field, Input, KV, LinkBtn, PageHeader, ReadOnlyBanner, Select, StatusBadge, Tabs, Textarea, useAct, useToast, type Col,
} from "../components/ui";
import { ProductCombo } from "../components/productPicker";
import { audit, balance, nextId } from "../domain/core";
import { compatibleWith, duplicateProduct, emptyProduct, LIST_KINDS, saveProductExtra, SPEC_SUGGESTIONS, listName, ORIGINS, PRODUCT_TYPES, productQty, saveListItem, setProductActive } from "../domain/products";
import { isResaleOnly, shownType } from "../domain/saleTax";
import { isKit, saveKit } from "../domain/kits";
import { parseCsv } from "../domain/sheets";
import type { Db, ListKind, Product, ProductFiscal } from "../domain/types";
import { brl, dt } from "../format";
import { shrinkImage } from "../lib/image";
import { p, to } from "../routes";
import { useCtx } from "../session";

const supplierName = (db: Db, id?: string) => db.suppliers.find((s) => s.id === id)?.name ?? "—";

// ---- C01 ----
function C01() {
  const ctx = useCtx();
  const act = useAct();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("ativos");
  const resale = isResaleOnly(ctx.company);
  const rows = ctx.db.products.filter((x) =>
    (!type || shownType(x, resale) === type) && (!group || x.groupId === group) && (status === "todos" || x.active === (status === "ativos")) &&
    `${x.code} ${x.name} ${x.ncm}`.toLowerCase().includes(q.toLowerCase()));
  const canEdit = !ctx.readOnly && ctx.can("estoque", "editar");
  const canCreate = !ctx.readOnly && ctx.can("estoque", "criar");
  const cols: Col<Product>[] = [
    { h: "Código", cell: (r) => r.code, export: (r) => r.code },
    { h: "Nome", cell: (r) => r.name, export: (r) => r.name },
    { h: "Tipo", cell: (r) => PRODUCT_TYPES[shownType(r, resale)], export: (r) => PRODUCT_TYPES[shownType(r, resale)] },
    { h: "Grupo", cell: (r) => listName(ctx.db, r.groupId), export: (r) => listName(ctx.db, r.groupId) },
    { h: "Quantidade", cell: (r) => (r.recordType === "S" ? "—" : productQty(ctx.db, r.id, ctx.companyIds)), right: true, export: (r) => productQty(ctx.db, r.id, ctx.companyIds) },
    { h: "Preço de venda", cell: (r) => (r.salePrice ? brl(r.salePrice) : "—"), right: true, export: (r) => r.salePrice ?? "" },
    { h: "Situação", cell: (r) => <StatusBadge s={r.active ? "ativo" : "inativo"} />, export: (r) => (r.active ? "ativo" : "inativo") },
    ...(canEdit || canCreate ? [{ h: "", cell: (r: Product) => <span className="flex justify-end gap-1">
      {canCreate && <Btn variant="ghost" onClick={(e) => { e.stopPropagation(); nav(p(`/cadastros/produtos/novo?copiar=${encodeURIComponent(r.id)}`)); }}>Duplicar</Btn>}
      {canEdit && <Btn variant="ghost" onClick={(e) => { e.stopPropagation(); act((db) => setProductActive(db, r.id, !r.active, ctx.user.id), { ok: r.active ? "Produto inativado." : "Produto reativado." }); }}>{r.active ? "Inativar" : "Reativar"}</Btn>}
    </span> }] : []),
  ];
  return (
    <>
      <PageHeader code="C01" title="Produtos" actions={<>
        <ExportBar name="produtos" rows={rows} cols={cols} />
        <LinkBtn to={p("/cadastros/listas")}>Grupos e categorias</LinkBtn>
        <LinkBtn to={p("/cadastros/kits")}>Montagem de kits</LinkBtn>
        <LinkBtn to={p("/codigos-mae")}>Códigos-mãe</LinkBtn>
        {ctx.can("estoque", "criar") && !ctx.readOnly && <><LinkBtn to={p("/cadastros/produtos/importar")}>Importar planilha</LinkBtn><LinkBtn variant="primary" to={p("/cadastros/produtos/novo")}>Novo produto</LinkBtn></>}
      </>} />
      {ctx.readOnly && <ReadOnlyBanner />}
      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder="Buscar por código, nome ou NCM" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <Select aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value)} className="max-w-52"><option value="">Todos os tipos</option>{Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select aria-label="Grupo" value={group} onChange={(e) => setGroup(e.target.value)} className="max-w-48"><option value="">Todos os grupos</option>{ctx.db.lists.filter((x) => x.kind === "grupo").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-36"><option value="ativos">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option></Select>
      </div>
      <DataTable rows={rows} cols={cols} onRow={(r) => p(to("/cadastros/produtos/:id", { id: r.id }))} empty={<Empty text="Nenhum produto com esses filtros." action={<LinkBtn variant="primary" to={p("/cadastros/produtos/novo")}>Novo produto</LinkBtn>} />} />
    </>
  );
}

// ---- C02 ----
function ListSelect({ kind, label, value, onChange }: { kind: ListKind; label: string; value?: string; onChange: (v: string) => void }) {
  const ctx = useCtx();
  return (
    <Field label={label}>
      <Select value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">Escolha…</option>
        {ctx.db.lists.filter((x) => x.kind === kind && (x.active || x.id === value)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </Select>
    </Field>
  );
}

function C02() {
  const ctx = useCtx();
  const { id } = useParams();
  const act = useAct();
  const toast = useToast();
  const nav = useNavigate();
  const cur = id ? ctx.db.products.find((x) => x.id === id) : undefined;
  const [query] = useSearchParams();
  const source = cur ? undefined : ctx.db.products.find((x) => x.id === query.get("copiar"));
  const [f, setF] = useState<Product>(cur ? { ...cur, fiscal: cur.fiscal ?? {} } : source ? duplicateProduct(source) : emptyProduct());
  const [dirty, setDirty] = useState(false);
  const extraOf = (cur ?? source) && ctx.db.productExtras.find((x) => x.id === (cur ?? source)!.id);
  const [desc, setDesc] = useState(extraOf?.description ?? "");
  const [specs, setSpecs] = useState(extraOf?.specs ?? []);
  const [compat, setCompat] = useState<string[]>(extraOf?.compatible ?? []);
  const [compatQ, setCompatQ] = useState("");
  const set = <K extends keyof Product>(k: K, v: Product[K]) => { setF((x) => ({ ...x, [k]: v })); setDirty(true); };
  const fiscal = f.fiscal ?? {};
  const setFiscal = <K extends keyof ProductFiscal>(k: K, v: ProductFiscal[K]) => set("fiscal", { ...fiscal, [k]: v });
  const [comp, setComp] = useState({ productId: "", qty: 1 });
  const cancel = () => { if (!dirty || confirm("Descartar alterações?")) nav(p("/cadastros/produtos")); };
  const isService = f.recordType === "S";
  const num = (label: string, value: number | undefined, onChange: (v: number | undefined) => void, step = "0.01") => (
    <Field label={label}><Input type="number" min={0} step={step} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} /></Field>
  );
  const txt = (label: string, k: "cstSale" | "cstLoan" | "classCode" | "taxSource", max?: number) => (
    <Field label={label}><Input value={fiscal[k] ?? ""} maxLength={max} onChange={(e) => setFiscal(k, e.target.value)} /></Field>
  );
  const kit = f.klass === "kit";
  const save = () => {
    act((db) => {
      if (!f.code.trim() || !f.name.trim()) throw new Error("Informe código e nome.");
      if (db.products.some((x) => x.code.toLowerCase() === f.code.trim().toLowerCase() && x.id !== f.id)) throw new Error("Código já existe.");
      if (!isService && !kit && !/^\d{8}$/.test(f.ncm)) throw new Error("NCM deve ter 8 dígitos.");
      if (kit && f.kitComponents.length < 2) throw new Error("Kit exige dois ou mais produtos.");
      const value: Product = {
        ...f,
        klass: kit ? "kit" : f.requiresSerial && !isService ? "equipamento" : "material",
        requiresSerial: !isService && !kit && f.requiresSerial,
      };
      if (value.id) {
        const old = db.products.find((x) => x.id === value.id)!;
        const fiscalChanged = old.ncm !== value.ncm || JSON.stringify(old.fiscal ?? {}) !== JSON.stringify(value.fiscal ?? {});
        Object.assign(old, value, { version: fiscalChanged ? old.version + 1 : old.version });
        saveProductExtra(db, old.id, desc, specs, compat);
        audit(db, ctx.user.id, "produto.editado", old.id);
        return old.id;
      }
      const np = { ...value, id: nextId(db, "prod") };
      db.products.push(np);
      // duplicado: leva também o NCM e CFOP por estado do original
      if (source) db.productTax.push(...db.productTax.filter((x) => x.productId === source.id).map((x) => ({ ...x, productId: np.id })));
      saveProductExtra(db, np.id, desc, specs, compat);
      audit(db, ctx.user.id, "produto.criado", np.id);
      return np.id;
    }, { ok: "Produto salvo.", go: (pid) => p(to("/cadastros/produtos/:id", { id: pid })) });
  };
  return (
    <>
      <PageHeader code="C02" title={cur ? "Editar produto" : "Novo produto"} subtitle={source ? `Cópia de ${source.code} · ${source.name}. Informe o novo código e salve.` : undefined} actions={<LinkBtn to={p("/cadastros/listas")}>Grupos e categorias</LinkBtn>} />
      <Card title="Identificação">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Código"><Input value={f.code} onChange={(e) => set("code", e.target.value)} /></Field>
          <Field label="Nome" className="sm:col-span-2"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Tipo de produto"><Select value={f.recordType} onChange={(e) => set("recordType", e.target.value as Product["recordType"])}>{Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <ListSelect kind="grupo" label="Grupo" value={f.groupId} onChange={(v) => set("groupId", v || undefined)} />
          <ListSelect kind="categoria" label="Categoria" value={f.categoryId} onChange={(v) => set("categoryId", v || undefined)} />
          <ListSelect kind="centro_receita" label="Centro de receitas" value={f.revenueCenterId} onChange={(v) => set("revenueCenterId", v || undefined)} />
          <Field label="Fornecedor"><Select value={f.supplierId ?? ""} onChange={(e) => set("supplierId", e.target.value || undefined)}><option value="">Escolha…</option>{ctx.db.suppliers.filter((s) => s.active || s.id === f.supplierId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Unidade"><Input value={f.unit} onChange={(e) => set("unit", e.target.value.toUpperCase())} /></Field>
          {!isService && num("Garantia (meses)", f.warrantyMonths, (v) => set("warrantyMonths", v ?? 0), "1")}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          {!isService && <>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.requiresSerial} onChange={(e) => set("requiresSerial", e.target.checked)} /> Controla número de série</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.requiresIccid} onChange={(e) => set("requiresIccid", e.target.checked)} /> Exige ICCID</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={kit} onChange={(e) => set("klass", e.target.checked ? "kit" : "equipamento")} /> É um kit</label>
          </>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} /> Ativo</label>
        </div>
        {kit && !isService && (
          <div className="mt-4 rounded-lg border border-slate-200 p-3">
            <h3 className="mb-2 text-sm font-semibold">Componentes do kit</h3>
            <ul className="mb-2 text-sm">{f.kitComponents.map((c) => <li key={c.productId}>{c.qty} × {ctx.db.products.find((x) => x.id === c.productId)?.name} <Btn variant="ghost" onClick={() => set("kitComponents", f.kitComponents.filter((k) => k.productId !== c.productId))}>remover</Btn></li>)}</ul>
            <div className="flex gap-2">
              <ProductCombo className="min-w-0 flex-1" ariaLabel="Componente" value={comp.productId} onChange={(v) => setComp({ ...comp, productId: v })} options={ctx.db.products.filter((x) => x.klass !== "kit" && x.id !== f.id)} />
              <Input type="number" min={1} value={comp.qty} onChange={(e) => setComp({ ...comp, qty: Number(e.target.value) })} className="w-24" />
              <Btn variant="secondary" disabled={!comp.productId} onClick={() => { set("kitComponents", [...f.kitComponents.filter((k) => k.productId !== comp.productId), comp]); setComp({ productId: "", qty: 1 }); }}>Adicionar</Btn>
            </div>
          </div>
        )}
      </Card>

      <Card title="Descrição adicional e características" className="mt-3">
        <Field label="Descrição adicional"><Textarea rows={3} value={desc} onChange={(e) => { setDesc(e.target.value); setDirty(true); }} placeholder="Texto livre para catálogo e proposta comercial" /></Field>
        <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Características</h3>
        <datalist id="spec-names">{SPEC_SUGGESTIONS.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="grid gap-2">
          {specs.map((sp, i) => (
            <div key={i} className="flex gap-2">
              <Input list="spec-names" aria-label="Característica" placeholder="Ex.: Canais" className="max-w-xs" value={sp.name} onChange={(e) => { setSpecs(specs.map((x, k) => (k === i ? { ...x, name: e.target.value } : x))); setDirty(true); }} />
              <Input aria-label="Valor" placeholder="Ex.: 4" value={sp.value} onChange={(e) => { setSpecs(specs.map((x, k) => (k === i ? { ...x, value: e.target.value } : x))); setDirty(true); }} />
              <Btn variant="ghost" onClick={() => { setSpecs(specs.filter((_, k) => k !== i)); setDirty(true); }}>Remover</Btn>
            </div>
          ))}
        </div>
        <div className="mt-2"><Btn variant="secondary" onClick={() => { setSpecs([...specs, { name: "", value: "" }]); setDirty(true); }}>+ Característica</Btn></div>
        <p className="mt-2 text-xs text-slate-500">Cada produto tem as suas: canais, IA, câmera, armazenamento, conectividade… Escolha da lista ou escreva outra.</p>
      </Card>

      <Card title="Produtos compatíveis" className="mt-3">
        <Input placeholder="Buscar produto para marcar" value={compatQ} onChange={(e) => setCompatQ(e.target.value)} className="mb-2 max-w-sm" />
        <div className="grid max-h-56 gap-1 overflow-y-auto text-sm sm:grid-cols-2">
          {ctx.db.products.filter((x) => x.id !== f.id && (compat.includes(x.id) || `${x.code} ${x.name}`.toLowerCase().includes(compatQ.toLowerCase()))).map((x) => (
            <label key={x.id} className="flex items-center gap-2"><input type="checkbox" checked={compat.includes(x.id)} onChange={(e) => { setCompat(e.target.checked ? [...compat, x.id] : compat.filter((k) => k !== x.id)); setDirty(true); }} /> {x.code} · {x.name}</label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">Marque com quais produtos este funciona. Vale nos dois sentidos: aparece também na ficha dos produtos marcados.</p>
      </Card>

      <Card title="Preços" className="mt-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {ctx.seeCost && num("Preço de custo de referência (R$)", f.costPrice, (v) => set("costPrice", v))}
          {num("Preço de venda (R$)", f.salePrice, (v) => set("salePrice", v))}
        </div>
        <p className="mt-2 text-xs text-slate-500">O custo real é de cada número de série, conforme o lote de compra. O preço de custo daqui é só referência.</p>
      </Card>

      {!isService && (
        <Card title="Peso e medidas" className="mt-3">
          <div className="grid gap-3 sm:grid-cols-5">
            {num("Peso bruto (kg)", f.grossWeight, (v) => set("grossWeight", v), "0.001")}
            {num("Peso líquido (kg)", f.netWeight, (v) => set("netWeight", v), "0.001")}
            {num("Comprimento (cm)", f.length, (v) => set("length", v), "0.1")}
            {num("Largura (cm)", f.width, (v) => set("width", v), "0.1")}
            {num("Altura (cm)", f.height, (v) => set("height", v), "0.1")}
          </div>
        </Card>
      )}

      <Card title="Informações fiscais" className="mt-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Origem da mercadoria" className="sm:col-span-2"><Select value={fiscal.origin ?? ""} onChange={(e) => setFiscal("origin", e.target.value)}><option value="">Escolha…</option>{ORIGINS.map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}</Select></Field>
          <Field label={isService ? "NCM (não se aplica a serviço)" : "NCM (8 dígitos)"}><Input value={f.ncm} maxLength={8} disabled={isService} onChange={(e) => set("ncm", e.target.value.replace(/\D/g, ""))} /></Field>
        </div>
        <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Valor aproximado dos tributos (%)</h3>
        <div className="grid gap-3 sm:grid-cols-4">
          {num("Federal", fiscal.taxFederal, (v) => setFiscal("taxFederal", v))}
          {num("Estadual", fiscal.taxState, (v) => setFiscal("taxState", v))}
          {num("Municipal", fiscal.taxCity, (v) => setFiscal("taxCity", v))}
          {txt("Fonte (ex.: IBPT)", "taxSource")}
        </div>
        <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">ICMS, PIS e COFINS</h3>
        <div className="grid gap-3 sm:grid-cols-4">
          {num("Redução de alíquota do ICMS (%)", fiscal.icmsReduction, (v) => setFiscal("icmsReduction", v))}
          {num("DIFAL (%)", fiscal.difal, (v) => setFiscal("difal", v))}
          {num("PIS (%)", fiscal.pis, (v) => setFiscal("pis", v))}
          {num("COFINS (%)", fiscal.cofins, (v) => setFiscal("cofins", v))}
          {txt("CST de venda", "cstSale", 4)}
          {txt("CST de comodato", "cstLoan", 4)}
          {txt("Código de classificação tributária", "classCode", 10)}
          <Field label="Ativo imobilizado: tabela de tributação"><Select value={fiscal.assetTable ? "padrao" : ""} onChange={(e) => setFiscal("assetTable", e.target.value === "padrao" || undefined)}><option value="">Não se aplica</option><option value="padrao">Convênio padrão</option></Select></Field>
        </div>
        <p className="mt-2 text-xs text-slate-500">Alíquotas e códigos devem ser confirmados pelo contador. Mudança em campo fiscal cria nova versão e vale só para notas futuras.</p>
      </Card>

      <Card title="Imagem" className="mt-3">
        <div className="flex flex-wrap items-center gap-3">
          {f.image && <img src={f.image} alt={`Foto de ${f.name}`} className="h-32 w-32 rounded-lg border border-slate-200 object-contain" />}
          <input type="file" accept="image/*" aria-label="Imagem do produto" className="text-sm" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { set("image", await shrinkImage(file)); } catch { toast.err("Não foi possível ler a imagem."); } }} />
          {f.image && <Btn variant="ghost" onClick={() => set("image", undefined)}>Remover imagem</Btn>}
        </div>
      </Card>
      <div className="mt-4 flex gap-2"><Btn onClick={save} disabled={ctx.readOnly || !ctx.can("estoque", cur ? "editar" : "criar")}>Salvar</Btn><Btn variant="secondary" onClick={cancel}>Cancelar</Btn></div>
    </>
  );
}

// ---- C03 ----
const pct = (v?: number) => (v === undefined ? "—" : `${v.toLocaleString("pt-BR")}%`);

function C03() {
  const ctx = useCtx();
  const act = useAct();
  const { id } = useParams();
  const [tab, setTab] = useState("Geral");
  const prod = ctx.db.products.find((x) => x.id === id);
  if (!prod) return <Empty text="Produto não encontrado." action={<LinkBtn to={p("/cadastros/produtos")}>Voltar</LinkBtn>} />;
  const { db } = ctx;
  const fiscal = prod.fiscal ?? {};
  const stock = ctx.companyIds.map((cid) => ({ cid, loc: db.locations.filter((l) => l.companyId === cid).map((l) => ({ l, q: balance(db, cid, prod.id, l.id) })).filter((x) => x.q !== 0) }));
  const serials = db.serials.filter((s) => s.productId === prod.id && s.locationId && ctx.companyIds.includes(s.ownerCompanyId));
  const movs = db.movements.filter((m) => m.productId === prod.id && ctx.companyIds.includes(m.companyId)).slice(-8).reverse();
  const inbound = (sid?: string) => db.inbounds.find((i) => i.id === sid);
  return (
    <>
      <PageHeader code="C03" title={prod.name} subtitle={<>{prod.code} · versão {prod.version} · <StatusBadge s={prod.active ? "ativo" : "inativo"} /></>} actions={<>
        <LinkBtn variant="primary" to={p(to("/cadastros/produtos/:id/editar", { id: prod.id }))}>Editar</LinkBtn>
        {!ctx.readOnly && ctx.can("estoque", "editar") && <Btn variant="secondary" onClick={() => act((d) => setProductActive(d, prod.id, !prod.active, ctx.user.id), { ok: prod.active ? "Produto inativado." : "Produto reativado." })}>{prod.active ? "Inativar" : "Reativar"}</Btn>}
        <LinkBtn to={p(to("/estoque/produtos/:id", { id: prod.id }))}>Ver no estoque</LinkBtn>
        <LinkBtn to={p("/cadastros/produtos")}>Voltar</LinkBtn></>} />
      <Tabs tabs={["Geral", "Fiscal", "Séries e custos", "Movimentações"]} value={tab} onChange={setTab} />
      {tab === "Geral" && (
        <>
          <Card>
            <div className="flex flex-wrap gap-4">
              {prod.image && <img src={prod.image} alt={`Foto de ${prod.name}`} className="h-32 w-32 rounded-lg border border-slate-200 object-contain" />}
              <div className="min-w-0 flex-1"><KV items={[
                ["Quantidade em estoque", <strong key="q">{productQty(db, prod.id, ctx.companyIds)} {prod.unit}</strong>], ["Tipo", PRODUCT_TYPES[shownType(prod, isResaleOnly(ctx.company))]],
                ["Grupo", listName(db, prod.groupId)], ["Categoria", listName(db, prod.categoryId)], ["Centro de receitas", listName(db, prod.revenueCenterId)], ["Fornecedor", supplierName(db, prod.supplierId)],
                ["Preço de venda", prod.salePrice ? brl(prod.salePrice) : "—"], ...(ctx.seeCost ? ([["Custo de referência", prod.costPrice ? brl(prod.costPrice) : "—"]] as [string, string][]) : []),
                ["Peso bruto / líquido", `${prod.grossWeight ?? "—"} / ${prod.netWeight ?? "—"} kg`], ["Medidas (C × L × A)", `${prod.length ?? "—"} × ${prod.width ?? "—"} × ${prod.height ?? "—"} cm`],
                ["Controla série", prod.requiresSerial ? "Sim" : "Não"], ["Garantia", `${prod.warrantyMonths} meses`],
              ]} /></div>
            </div>
          </Card>
          {(() => {
            const extra = db.productExtras.find((x) => x.id === prod.id);
            if (!extra) return null;
            return (
              <Card title="Descrição e características" className="mt-3">
                {extra.description && <p className="mb-2 whitespace-pre-line text-sm">{extra.description}</p>}
                {extra.specs.length > 0 && <KV items={extra.specs.map((x): [string, string] => [x.name, x.value])} />}
              </Card>
            );
          })()}
          {(() => {
            const list = compatibleWith(db, prod.id);
            if (!list.length) return null;
            return (
              <Card title="Produtos compatíveis" className="mt-3">
                <div className="flex flex-wrap gap-2">{list.map((x) => <LinkBtn key={x.id} to={p(to("/cadastros/produtos/:id", { id: x.id }))}>{x.name}</LinkBtn>)}</div>
              </Card>
            );
          })()}
          <Card title="Saldo por empresa e local" className="mt-3">
            {stock.every((s) => s.loc.length === 0) ? <p className="text-sm text-slate-500">Sem saldo.</p> : stock.map((s) => (
              <div key={s.cid} className="mb-2 text-sm"><strong>{db.companies.find((c) => c.id === s.cid)?.name}</strong>: {s.loc.map((x) => `${x.l.name} (${x.q})`).join(" · ")}</div>
            ))}
          </Card>
        </>
      )}
      {tab === "Fiscal" && (
        <Card><KV items={[
          ["Origem", ORIGINS.find(([k]) => k === fiscal.origin)?.join(" · ") ?? "—"], ["NCM", prod.ncm || "—"],
          ["Tributos aproximados (fed. / est. / mun.)", `${pct(fiscal.taxFederal)} / ${pct(fiscal.taxState)} / ${pct(fiscal.taxCity)}`], ["Fonte", fiscal.taxSource || "—"],
          ["Redução de ICMS", pct(fiscal.icmsReduction)], ["DIFAL", pct(fiscal.difal)], ["PIS / COFINS", `${pct(fiscal.pis)} / ${pct(fiscal.cofins)}`],
          ["CST de venda / comodato", `${fiscal.cstSale || "—"} / ${fiscal.cstLoan || "—"}`], ["Classificação tributária", fiscal.classCode || "—"],
          ["Tabela do ativo imobilizado", fiscal.assetTable ? "Convênio padrão" : "—"],
        ]} />
          <p className="mt-3"><LinkBtn to={p("/cadastros/tributacao/produtos")}>CFOP e NCM por estado</LinkBtn></p></Card>
      )}
      {tab === "Séries e custos" && (
        <Card title={`Séries em estoque (${serials.length})`}>
          <DataTable rows={serials} cols={[
            { h: "Série", cell: (s) => s.serial }, { h: "Lote de compra (entrada)", cell: (s) => inbound(s.inboundId)?.number ?? "—" },
            { h: "Entrada em", cell: (s) => dt(s.createdAt) }, { h: "Situação", cell: (s) => <StatusBadge s={s.commercial} /> },
            ...(ctx.seeCost ? [{ h: "Custo da série", cell: (s: (typeof serials)[number]) => brl(s.cost), right: true }] : []),
          ]} onRow={(s) => p(to("/estoque/equipamentos/:id", { id: s.id }))} empty={<p className="text-sm text-slate-500">{prod.requiresSerial ? "Nenhuma série em estoque." : "Este produto não controla série."}</p>} />
        </Card>
      )}
      {tab === "Movimentações" && (
        <Card><DataTable rows={movs} cols={[{ h: "Quando", cell: (m) => dt(m.at) }, { h: "Tipo", cell: (m) => m.kind }, { h: "Qtd", cell: (m) => m.qty, right: true }]} empty={<p className="text-sm text-slate-500">Sem movimentações.</p>} /></Card>
      )}
    </>
  );
}

// ---- C04 ----
const TYPE_CODES = Object.keys(PRODUCT_TYPES);
function C04() {
  const ctx = useCtx();
  const act = useAct();
  const nav = useNavigate();
  const [text, setText] = useState("");
  const header = "codigo;nome;tipo(P=venda/M=consumo/S=servico/C=imobilizado);grupo;controla_serie(S/N);ncm;garantia_meses;preco_venda";
  const rows = text.trim() ? parseCsv(text).filter((r, i) => !(i === 0 && r[0].toLowerCase().startsWith("codigo"))) : [];
  const parsed = rows.map((r, i) => {
    const [code, name, tipo, group, serie, ncm, gar, price] = r;
    const errs: string[] = [];
    if (!code) errs.push("código vazio");
    if (!name) errs.push("nome vazio");
    if (!TYPE_CODES.includes(tipo)) errs.push("tipo deve ser P, M, S ou C");
    if (tipo !== "S" && !/^\d{8}$/.test(ncm ?? "")) errs.push("NCM deve ter 8 dígitos");
    if (ctx.db.products.some((x) => x.code === code)) errs.push("código já existe");
    return { line: i + 1, code, name, tipo, group: group?.trim() ?? "", serie, ncm: ncm ?? "", gar, price, errs };
  });
  const ok = parsed.filter((x) => x.errs.length === 0);
  const model = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([header + "\r\nCAM-200;Câmera exemplo;P;Câmeras;S;85258999;12;350,00"], { type: "text/csv" })); a.download = "modelo-produtos.csv"; a.click(); };
  return (
    <>
      <PageHeader code="C04" title="Importar produtos por planilha" subtitle="Nada é gravado antes de confirmar. Linha com erro é listada e não bloqueia as demais." />
      <Card>
        <div className="mb-3 flex gap-2">
          <Btn variant="secondary" onClick={model}>Baixar modelo</Btn>
          <label className="inline-flex cursor-pointer items-center rounded-md border border-slate-300 px-3 py-2 text-sm">Enviar arquivo CSV<input type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} /></label>
        </div>
        <Field label="Ou cole o conteúdo do CSV"><Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={header} /></Field>
        {parsed.length > 0 && (
          <div className="mt-3 text-sm">
            <p><strong>{ok.length}</strong> linha(s) válida(s), <strong className="text-red-700">{parsed.length - ok.length}</strong> com erro.</p>
            <ul className="mt-1 list-disc pl-5 text-red-700">{parsed.filter((x) => x.errs.length).map((x) => <li key={x.line}>Linha {x.line} ({x.code || "sem código"}): {x.errs.join(", ")}</li>)}</ul>
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <Btn disabled={ok.length === 0 || !ctx.can("estoque", "criar")} onClick={() => act((db) => {
            for (const x of ok) {
              const serial = x.tipo !== "S" && x.serie?.toUpperCase() === "S";
              const group = x.group ? db.lists.find((l) => l.kind === "grupo" && l.name.toLowerCase() === x.group.toLowerCase()) ?? saveListItem(db, { kind: "grupo", name: x.group }, ctx.user.id) : undefined;
              db.products.push({ ...emptyProduct(), id: nextId(db, "prod"), code: x.code, name: x.name, recordType: x.tipo as Product["recordType"], klass: serial ? "equipamento" : "material", requiresSerial: serial, warrantyMonths: Number(x.gar) || 0, ncm: x.ncm, groupId: group?.id, salePrice: Number(x.price?.replace(",", ".")) || undefined });
            }
            audit(db, ctx.user.id, "produto.importacao", "planilha", undefined, `${ok.length} produtos`);
            return ok.length;
          }, { ok: (n) => `${n} produtos importados`, go: p("/cadastros/produtos") })}>Confirmar importação</Btn>
          <Btn variant="secondary" onClick={() => nav(p("/cadastros/produtos"))}>Cancelar</Btn>
        </div>
      </Card>
    </>
  );
}

// ---- C16 ----
function C16() {
  const ctx = useCtx();
  const act = useAct();
  const [kind, setKind] = useState<ListKind>("grupo");
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const rows = ctx.db.lists.filter((x) => x.kind === kind);
  const can = !ctx.readOnly && ctx.can("estoque", "editar");
  const used = (id: string) => ctx.db.products.filter((x) => x.groupId === id || x.categoryId === id || x.revenueCenterId === id).length;
  return (
    <>
      <PageHeader code="C16" title="Grupos, categorias e centros de receita" subtitle="São as listas usadas no cadastro de produto. Item em uso não é apagado: inative para não aparecer mais." actions={<LinkBtn to={p("/cadastros/produtos")}>Voltar aos produtos</LinkBtn>} />
      <Tabs tabs={Object.values(LIST_KINDS)} value={LIST_KINDS[kind]} onChange={(t) => { setKind((Object.keys(LIST_KINDS) as ListKind[]).find((k) => LIST_KINDS[k] === t)!); setEdit(null); setName(""); }} />
      {can && (
        <Card>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const r = act((db) => saveListItem(db, { kind, name }, ctx.user.id), { ok: "Item criado." }); if (r.ok) setName(""); }}>
            <Input className="max-w-sm" aria-label="Nome do novo item" placeholder={`Novo item em ${LIST_KINDS[kind].toLowerCase()}`} value={name} onChange={(e) => setName(e.target.value)} />
            <Btn type="submit">Criar</Btn>
          </form>
        </Card>
      )}
      <div className="mt-3">
        <DataTable rows={rows} keyOf={(r) => r.id} cols={[
          { h: "Nome", cell: (r) => edit?.id === r.id ? <Input aria-label="Nome" value={edit.name} onChange={(e) => setEdit({ id: r.id, name: e.target.value })} /> : r.name },
          { h: "Produtos usando", cell: (r) => used(r.id), right: true },
          { h: "Situação", cell: (r) => <StatusBadge s={r.active ? "ativo" : "inativo"} /> },
          { h: "", cell: (r) => can && (
            <span className="flex justify-end gap-1">
              {edit?.id === r.id
                ? <Btn onClick={() => { const res = act((db) => saveListItem(db, { id: r.id, kind, name: edit.name }, ctx.user.id), { ok: "Salvo." }); if (res.ok) setEdit(null); }}>Salvar</Btn>
                : <Btn variant="ghost" onClick={() => setEdit({ id: r.id, name: r.name })}>Editar</Btn>}
              <Btn variant="ghost" onClick={() => act((db) => saveListItem(db, { id: r.id, kind, name: r.name, active: !r.active }, ctx.user.id))}>{r.active ? "Inativar" : "Reativar"}</Btn>
            </span>) },
        ]} empty={<Empty text="Nenhum item ainda." />} />
      </div>
    </>
  );
}

// ---- C19 ----
const blankKit = () => ({ id: "", code: "", name: "", salePrice: "", components: [{ productId: "", qty: 1 }, { productId: "", qty: 1 }] });

function C19() {
  const ctx = useCtx();
  const act = useAct();
  const [f, setF] = useState<ReturnType<typeof blankKit> | null>(null);
  const kits = ctx.db.products.filter(isKit);
  const options = ctx.db.products.filter((x) => x.klass !== "kit" && x.recordType !== "S" && x.active);
  const canEdit = !ctx.readOnly && ctx.can("estoque", "criar");
  const compose = (k: Product) => k.kitComponents.map((c) => `${c.qty}× ${ctx.db.products.find((x) => x.id === c.productId)?.name ?? "?"}`).join(" + ");
  const setComp = (i: number, v: Partial<{ productId: string; qty: number }>) => setF((x) => x && { ...x, components: x.components.map((c, k) => (k === i ? { ...c, ...v } : c)) });
  return (
    <>
      <PageHeader code="C19" title="Montagem de kits" subtitle="O kit junta dois ou mais produtos. Ao vender o kit, o estoque de cada produto dele é baixado." actions={<><LinkBtn to={p("/cadastros/produtos")}>Voltar aos produtos</LinkBtn>{canEdit && !f && <Btn onClick={() => setF(blankKit())}>Novo kit</Btn>}</>} />
      {ctx.readOnly && <ReadOnlyBanner />}
      {f && (
        <Card title={f.id ? "Editar kit" : "Novo kit"} className="mb-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Código"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
            <Field label="Nome do kit" className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Preço de venda (R$)"><Input type="number" min={0} step="0.01" value={f.salePrice} onChange={(e) => setF({ ...f, salePrice: e.target.value })} /></Field>
          </div>
          <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Produtos do kit</h3>
          <div className="grid gap-2">
            {f.components.map((c, i) => (
              <div key={i} className="flex gap-2">
                <ProductCombo className="min-w-0 flex-1" ariaLabel={`Produto ${i + 1}`} value={c.productId} onChange={(v) => setComp(i, { productId: v })}
                  options={options.filter((x) => x.id === c.productId || !f.components.some((o) => o.productId === x.id))} />
                <Input aria-label="Quantidade" type="number" min={1} step={1} className="w-24" value={c.qty} onChange={(e) => setComp(i, { qty: Number(e.target.value) })} />
                <Btn variant="ghost" disabled={f.components.length <= 2} onClick={() => setF({ ...f, components: f.components.filter((_, k) => k !== i) })}>Remover</Btn>
              </div>
            ))}
          </div>
          <div className="mt-2"><Btn variant="secondary" onClick={() => setF({ ...f, components: [...f.components, { productId: "", qty: 1 }] })}>+ Produto</Btn></div>
          <div className="mt-4 flex gap-2">
            <Btn onClick={() => { const r = act((db) => saveKit(db, { id: f.id || undefined, code: f.code, name: f.name, salePrice: f.salePrice === "" ? undefined : Number(f.salePrice), components: f.components }, ctx.user.id), { ok: "Kit salvo." }); if (r.ok) setF(null); }}>Salvar kit</Btn>
            <Btn variant="secondary" onClick={() => setF(null)}>Cancelar</Btn>
          </div>
        </Card>
      )}
      <DataTable rows={kits} cols={[
        { h: "Código", cell: (k: Product) => k.code }, { h: "Kit", cell: (k: Product) => k.name }, { h: "Composição", cell: compose },
        { h: "Disponível para venda", cell: (k: Product) => productQty(ctx.db, k.id, ctx.companyIds), right: true },
        { h: "Preço", cell: (k: Product) => (k.salePrice ? brl(k.salePrice) : "—"), right: true },
        { h: "", cell: (k: Product) => <span className="flex justify-end gap-1">
          {canEdit && <Btn variant="ghost" onClick={() => setF({ id: k.id, code: k.code, name: k.name, salePrice: k.salePrice?.toString() ?? "", components: k.kitComponents.map((c) => ({ ...c })) })}>Editar</Btn>}
          <LinkBtn to={p(to("/cadastros/produtos/:id", { id: k.id }))}>Ficha</LinkBtn></span> },
      ]} empty={<Empty text="Nenhum kit montado." />} />
    </>
  );
}

export const productScreens: Record<string, ComponentType> = { C01, C02, C03, C04, C16, C19 };
