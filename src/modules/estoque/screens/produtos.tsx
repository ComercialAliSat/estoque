// C01 a C04 (produtos) e C16 (grupos, categorias e centros de receita).
import { useState, type ComponentType } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Btn, Card, DataTable, Empty, ExportBar, Field, Input, KV, LinkBtn, PageHeader, ReadOnlyBanner, Select, StatusBadge, Tabs, Textarea, useAct, useToast, type Col,
} from "../components/ui";
import { audit, balance, nextId } from "../domain/core";
import { CONNECTORS, compatibleCameras, compatibleHosts, loadCatalog, previewCatalog, SLOT_TYPES, USE_CASES } from "../domain/catalogo";
import { duplicateProduct, emptyProduct, LIST_KINDS, saveProductExtra, SPEC_SUGGESTIONS, listName, ORIGINS, PRODUCT_TYPES, productQty, saveListItem, setProductActive } from "../domain/products";
import { parseCsv } from "../domain/sheets";
import type { Db, ListKind, Product, ProductExtra, ProductFiscal } from "../domain/types";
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
  const rows = ctx.db.products.filter((x) =>
    (!type || x.recordType === type) && (!group || x.groupId === group) && (status === "todos" || x.active === (status === "ativos")) &&
    `${x.code} ${x.name} ${x.ncm}`.toLowerCase().includes(q.toLowerCase()));
  const canEdit = !ctx.readOnly && ctx.can("estoque", "editar");
  const canCreate = !ctx.readOnly && ctx.can("estoque", "criar");
  const cols: Col<Product>[] = [
    { h: "Código", cell: (r) => r.code, export: (r) => r.code },
    { h: "Nome", cell: (r) => r.name, export: (r) => r.name },
    { h: "Tipo", cell: (r) => PRODUCT_TYPES[r.recordType], export: (r) => PRODUCT_TYPES[r.recordType] },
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
        {ctx.can("estoque", "criar") && !ctx.readOnly && <Btn variant="secondary" onClick={() => {
          const pv = previewCatalog(ctx.db);
          const create = pv.missing.length > 0 && confirm(`Catálogo de câmeras.\n\nJá cadastrados (só ganham o que falta, sem mexer em imagem, preço ou texto seu): ${pv.found.join(", ") || "nenhum"}.\n\nNão cadastrados: ${pv.missing.join(", ")}.\n\nOK = criar também os que faltam (NCM a preencher depois). Cancelar = só atualizar os existentes.`);
          act((db) => loadCatalog(db, ctx.user.id, create), { ok: "Catálogo carregado." });
        }}>Carregar catálogo de câmeras</Btn>}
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
  const [meta, setMeta] = useState<Pick<ProductExtra, "role" | "slotType" | "connector" | "ai" | "useCases">>({
    role: extraOf?.role, slotType: extraOf?.slotType, connector: extraOf?.connector, ai: extraOf?.ai, useCases: extraOf?.useCases,
  });
  const setM = (v: Partial<typeof meta>) => { setMeta((m) => ({ ...m, ...v })); setDirty(true); };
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
      if (!isService && !/^\d{8}$/.test(f.ncm)) throw new Error("NCM deve ter 8 dígitos.");
      if (kit && f.kitComponents.length === 0) throw new Error("Kit exige ao menos um componente.");
      const value: Product = {
        ...f,
        klass: kit ? "kit" : f.requiresSerial && !isService ? "equipamento" : "material",
        requiresSerial: !isService && f.requiresSerial,
      };
      if (value.id) {
        const old = db.products.find((x) => x.id === value.id)!;
        const fiscalChanged = old.ncm !== value.ncm || JSON.stringify(old.fiscal ?? {}) !== JSON.stringify(value.fiscal ?? {});
        Object.assign(old, value, { version: fiscalChanged ? old.version + 1 : old.version });
        saveProductExtra(db, old.id, desc, specs, meta);
        audit(db, ctx.user.id, "produto.editado", old.id);
        return old.id;
      }
      const np = { ...value, id: nextId(db, "prod") };
      db.products.push(np);
      // duplicado: leva também o NCM e CFOP por estado do original
      if (source) db.productTax.push(...db.productTax.filter((x) => x.productId === source.id).map((x) => ({ ...x, productId: np.id })));
      saveProductExtra(db, np.id, desc, specs, meta);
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
              <Select value={comp.productId} onChange={(e) => setComp({ ...comp, productId: e.target.value })}><option value="">Escolha o componente</option>{ctx.db.products.filter((x) => x.klass !== "kit" && x.id !== f.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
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

      <Card title="Ficha do catálogo (compatibilidade)" className="mt-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Papel no catálogo"><Select value={meta.role ?? ""} onChange={(e) => setM({ role: (e.target.value || undefined) as typeof meta.role })}><option value="">Não se aplica</option><option value="equipamento">Equipamento-base (dashcam / MDVR)</option><option value="camera">Câmera complementar</option></Select></Field>
          {meta.role === "equipamento" && <Field label="Câmeras externas"><Select value={meta.slotType ?? ""} onChange={(e) => setM({ slotType: (e.target.value || undefined) as typeof meta.slotType })}><option value="">Escolha…</option>{Object.entries(SLOT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
          {meta.role === "camera" && <Field label="Conector"><Select value={meta.connector ?? ""} onChange={(e) => setM({ connector: (e.target.value || undefined) as typeof meta.connector })}><option value="">Escolha…</option>{Object.entries(CONNECTORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
          {meta.role === "equipamento" && <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={!!meta.ai} onChange={(e) => setM({ ai: e.target.checked })} /> Tem IA embarcada</label>}
        </div>
        {meta.role === "camera" && (
          <div className="mt-3"><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Serve para</h3>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{Object.entries(USE_CASES).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={meta.useCases?.includes(k) ?? false} onChange={(e) => setM({ useCases: e.target.checked ? [...(meta.useCases ?? []), k] : (meta.useCases ?? []).filter((x) => x !== k) })} /> {v}</label>
            ))}</div></div>
        )}
        <p className="mt-2 text-xs text-slate-500">Com isso o sistema mostra, na ficha de cada produto, quais câmeras servem em cada equipamento e vice-versa.</p>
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
                ["Quantidade em estoque", <strong key="q">{productQty(db, prod.id, ctx.companyIds)} {prod.unit}</strong>], ["Tipo", PRODUCT_TYPES[prod.recordType]],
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
            const ex = db.productExtras.find((x) => x.id === prod.id);
            if (!ex?.role) return null;
            const list = ex.role === "equipamento" ? compatibleCameras(db, prod.id) : compatibleHosts(db, prod.id);
            return (
              <Card title={ex.role === "equipamento" ? "Câmeras compatíveis" : "Funciona com"} className="mt-3">
                <p className="mb-2 text-sm text-slate-600">
                  {ex.role === "equipamento" ? SLOT_TYPES[ex.slotType ?? "none"] : `Conector: ${ex.connector ? CONNECTORS[ex.connector] : "—"}`}
                  {ex.role === "camera" && ex.useCases?.length ? ` · Serve para: ${ex.useCases.map((u) => USE_CASES[u] ?? u).join(", ")}` : ""}
                </p>
                {list.length ? <div className="flex flex-wrap gap-2">{list.map((x) => <LinkBtn key={x.id} to={p(to("/cadastros/produtos/:id", { id: x.id }))}>{x.name}</LinkBtn>)}</div>
                  : <p className="text-sm text-slate-500">Nenhum produto compatível cadastrado.</p>}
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

export const productScreens: Record<string, ComponentType> = { C01, C02, C03, C04, C16 };
