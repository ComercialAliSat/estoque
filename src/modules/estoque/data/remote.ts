// Adaptador Supabase: carrega as tabelas est_* no mesmo formato usado pelas telas e grava as mudanças.
// Só a chave pública vai para o navegador; quem decide o que cada um pode fazer é o RLS no servidor.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DomainError } from "../domain/core";
import type { Action, Area, Db, Grant } from "../domain/types";
import { CONFIG_KEYS, DOC_COLLECTIONS, diffDb, hasServerChanges } from "./diff";
import { REMOTE } from "./mode";
import { emptyDb } from "./seed";

export const supabase: SupabaseClient | null = REMOTE
  ? createClient(import.meta.env.VITE_SUPABASE_URL as string, import.meta.env.VITE_SUPABASE_ANON_KEY as string)
  : null;

type Row = Record<string, any>;
const PAGE = 1000; // limite por consulta do Supabase

async function all(table: string, order: string, columns = "*"): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase!.from(table).select(columns);
    for (const col of order.split(",")) q = q.order(col);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw toError(error);
    out.push(...(data as unknown as Row[]));
    if (data.length < PAGE) return out;
  }
}

function toError(e: { code?: string; message: string }): Error {
  const msg =
    e.code === "23505" ? "Já existe um registro com esse código, nome ou série."
    : e.code === "42501" ? "Sem permissão para essa operação."
    : e.code === "23514" ? "Algum dado é inválido (o NCM, por exemplo, precisa ter 8 dígitos)."
    : e.message;
  return new DomainError(e.code ?? "banco", msg);
}

const ACTIONS: [string, Action][] = [["can_view", "ver"], ["can_create", "criar"], ["can_edit", "editar"], ["can_approve", "aprovar"], ["can_confirm", "confirmar"], ["can_export", "exportar"]];
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const opt = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

/** false enquanto a migration 0010 não foi aplicada: o sistema funciona, mas recusa gravar os campos novos. */
let productFieldsReady = true;
async function loadLists(): Promise<Row[]> {
  const { data, error } = await supabase!.from("est_lists").select("*").order("name");
  productFieldsReady = !error || !["42P01", "PGRST205"].includes(error.code);
  if (error && productFieldsReady) throw toError(error);
  return (data ?? []) as Row[];
}

/** Sem a migration 0011 a tabela ainda não existe: o sistema abre normalmente e essas coleções ficam vazias. */
async function loadDocs(): Promise<Row[]> {
  try {
    return await all("est_docs", "seq");
  } catch (e) {
    if (["42P01", "PGRST205"].includes((e as DomainError).code)) return [];
    throw e;
  }
}

export async function loadRemote(): Promise<Db> {
  const [companies, profiles, userCompanies, grants, locations, products, kits, taxTypes, productTax, serials, movements, history, notes, noteItems, log, suppliers, lists, docs] = await Promise.all([
    all("est_companies", "name"), all("est_profiles", "user_id"), all("est_user_companies", "user_id,company_id"), all("est_user_grants", "user_id,company_id,area"),
    all("est_locations", "name,id"), all("est_products", "code"), all("est_kit_components", "kit_product_id,component_product_id"),
    all("est_tax_types", "name,id"), all("est_product_tax", "product_id,uf"), all("est_serials", "serial"), all("est_movements", "at,id"),
    all("est_serial_history", "id"), all("est_audit_notes", "created_at,id"), all("est_audit_note_items", "note_id,line"), all("est_audit_log", "id"),
    all("est_suppliers", "name,id"), loadLists(), loadDocs(),
  ]);
  const db = emptyDb();
  db.uuid = true;
  db.companies = companies.map((c) => ({ id: c.id, name: c.name, cnpj: c.cnpj, ie: c.ie ?? "", regime: c.regime, invoiceSeries: c.invoice_series, nfeProvider: c.nfe_provider, nfeEnv: c.nfe_env, certificateOk: !!c.certificate_ref }));
  db.profiles = profiles.map((p) => {
    const companyIds = userCompanies.filter((u) => u.user_id === p.user_id).map((u) => u.company_id as string);
    const mine: Grant[] = grants.filter((g) => g.user_id === p.user_id).map((g) => ({ companyId: g.company_id, area: g.area as Area, actions: ACTIONS.filter(([col]) => g[col]).map(([, a]) => a) }));
    return { id: p.user_id, name: p.name, email: p.email, role: p.role, active: p.active, companyIds, canSeeCost: p.can_see_cost, grants: mine, areas: [...new Set(mine.map((g) => g.area))] };
  });
  db.locations = locations.map((l) => ({ id: l.id, companyId: l.company_id, name: l.name, type: l.type, responsible: l.responsible ?? "", active: l.active }));
  db.suppliers = suppliers.map((s) => ({ id: s.id, name: s.name, country: s.country, document: s.document, currency: s.currency, terms: s.terms ?? "", active: s.active }));
  db.lists = lists.map((l) => ({ id: l.id, kind: l.kind, name: l.name, active: l.active }));
  db.products = products.map((p) => ({
    groupId: p.group_id ?? undefined, categoryId: p.category_id ?? undefined, revenueCenterId: p.revenue_center_id ?? undefined, supplierId: p.supplier_id ?? undefined,
    grossWeight: opt(p.gross_weight), netWeight: opt(p.net_weight), length: opt(p.length_cm), width: opt(p.width_cm), height: opt(p.height_cm),
    costPrice: opt(p.cost_price), salePrice: opt(p.sale_price), image: p.image ?? undefined, fiscal: p.fiscal ?? {}, id: p.id, code: p.code, name: p.name, unit: p.unit, recordType: p.record_type, klass: p.klass, requiresSerial: p.requires_serial, requiresIccid: p.requires_iccid, warrantyMonths: p.warranty_months, ncm: p.ncm ?? "", active: p.active, version: p.version, kitComponents: kits.filter((k) => k.kit_product_id === p.id).map((k) => ({ productId: k.component_product_id, qty: k.qty })) }));
  db.taxTypes = taxTypes.map((t) => ({ id: t.id, companyId: t.company_id, name: t.name, operation: t.operation, ufFrom: t.uf_from, ufTo: t.uf_to, taxpayer: t.taxpayer, partnerFinancier: t.partner_financier, cfop: t.cfop ?? "", cst: t.cst ?? "", icms: Number(t.icms), ipi: Number(t.ipi), pis: Number(t.pis), cofins: Number(t.cofins), message: t.message ?? "", version: t.version, active: t.active }));
  db.productTax = productTax.map((t) => ({ productId: t.product_id, uf: t.uf, ncm: t.ncm ?? "", cfop: t.cfop ?? "" }));
  db.serials = serials.map((s) => ({ id: s.id, serial: s.serial, iccid: s.iccid ?? undefined, productId: s.product_id, ownerCompanyId: s.owner_company_id, locationId: s.location_id, custody: s.custody ?? "", commercial: s.commercial, technical: s.technical, inboundId: s.inbound_id ?? undefined, lotId: s.lot_id ?? undefined, cost: num(s.cost), purchasePrice: num(s.purchase_price), allocatedCost: Number(s.allocated_cost ?? 0), assignedCost: Number(s.assigned_cost ?? 0), costStatus: s.cost_status, reservationId: s.reservation_id ?? undefined, createdAt: s.created_at }));
  db.movements = movements.map((m) => ({ id: m.id, companyId: m.company_id, productId: m.product_id, serialId: m.serial_id ?? undefined, qty: Number(m.qty), kind: m.kind, fromLocationId: m.from_location_id, toLocationId: m.to_location_id, outcome: m.outcome ?? undefined, refType: m.ref_type, refId: m.ref_id, idempotencyKey: m.idempotency_key, reason: m.reason ?? undefined, at: m.at, by: m.user_id, reversalOf: m.reversal_of ?? undefined }));
  db.serialHistory = history.map((h) => ({ id: String(h.id), serialId: h.serial_id, at: h.at, by: h.user_id, field: h.field, from: h.from_value ?? "", to: h.to_value ?? "", ref: h.ref ?? "" }));
  db.auditNotes = notes.map((n) => ({
    id: n.id, number: n.number, companyId: n.company_id, direction: n.direction, reason: n.reason, justification: n.justification, locationId: n.location_id, createdAt: n.created_at, by: n.user_id,
    items: noteItems.filter((i) => i.note_id === n.id).map((i) => ({ productId: i.product_id, serials: i.serials, qty: Number(i.qty), unitCost: Number(i.unit_cost), cfop: i.cfop ?? "", cst: i.cst ?? "", icms: Number(i.icms), ipi: Number(i.ipi), pis: Number(i.pis), cofins: Number(i.cofins) })),
  }));
  for (const c of DOC_COLLECTIONS) (db as unknown as Record<string, unknown[]>)[c] = docs.filter((d) => d.collection === c).map((d) => d.data);
  for (const k of CONFIG_KEYS) {
    const d = docs.find((x) => x.collection === "config" && x.id === k);
    if (d) (db as unknown as Record<string, unknown>)[k] = d.data;
  }
  db.audit = log.map((a) => ({ id: String(a.id), at: a.at, by: a.user_id, companyId: a.company_id ?? undefined, action: a.action, ref: a.ref ?? "", detail: a.detail ?? undefined }));
  return db;
}

async function upsert(table: string, rows: Row[], onConflict: string) {
  if (!rows.length) return;
  const { error } = await supabase!.from(table).upsert(rows, { onConflict });
  if (error) throw toError(error);
}

export async function pushRemote(before: Db, after: Db): Promise<void> {
  const c = diffDb(before, after);
  const newFields = (p: (typeof c.products)[number]) => ({
    group_id: p.groupId ?? null, category_id: p.categoryId ?? null, revenue_center_id: p.revenueCenterId ?? null, supplier_id: p.supplierId ?? null,
    gross_weight: p.grossWeight ?? null, net_weight: p.netWeight ?? null, length_cm: p.length ?? null, width_cm: p.width ?? null, height_cm: p.height ?? null,
    cost_price: p.costPrice ?? null, sale_price: p.salePrice ?? null, image: p.image ?? null, fiscal: p.fiscal ?? {},
  });
  const usesNewFields = c.products.some((p) => p.recordType === "M" || p.recordType === "S" || Object.values(newFields(p)).some((v) => v !== null && JSON.stringify(v) !== "{}"));
  if (!productFieldsReady && (usesNewFields || c.lists.length)) throw new DomainError("banco_desatualizado", "O banco real ainda não foi atualizado para os campos novos do produto. Nada foi gravado.");
  await upsert("est_lists", c.lists.map((l) => ({ id: l.id, kind: l.kind, name: l.name, active: l.active })), "id");
  await upsert("est_suppliers", c.suppliers.map((s) => ({ id: s.id, name: s.name.trim(), country: s.country, document: s.document, currency: s.currency, terms: s.terms || null, active: s.active })), "id");
  await upsert("est_products", c.products.map((p) => ({ id: p.id, code: p.code.trim(), name: p.name.trim(), unit: p.unit, record_type: p.recordType, klass: p.klass, requires_serial: p.requiresSerial, requires_iccid: p.requiresIccid, warranty_months: p.warrantyMonths, ncm: p.ncm.replace(/\D/g, "") || null, active: p.active, version: p.version, ...(productFieldsReady ? newFields(p) : {}) })), "id");
  // componentes retirados de um kit também saem do banco
  const edited = c.products.filter((p) => before.products.some((x) => x.id === p.id)).map((p) => p.id);
  if (edited.length) {
    const { error } = await supabase!.from("est_kit_components").delete().in("kit_product_id", edited);
    if (error) throw toError(error);
  }
  await upsert("est_kit_components", c.products.flatMap((p) => p.kitComponents.map((k) => ({ kit_product_id: p.id, component_product_id: k.productId, qty: k.qty }))), "kit_product_id,component_product_id");
  await upsert("est_locations", c.locations.map((l) => ({ id: l.id, company_id: l.companyId, name: l.name.trim(), type: l.type, responsible: l.responsible || null, active: l.active })), "id");
  await upsert("est_tax_types", c.taxTypes.map((t) => ({ id: t.id, company_id: t.companyId, name: t.name, operation: t.operation, uf_from: t.ufFrom, uf_to: t.ufTo, taxpayer: t.taxpayer, partner_financier: t.partnerFinancier, cfop: t.cfop, cst: t.cst, icms: t.icms, ipi: t.ipi, pis: t.pis, cofins: t.cofins, message: t.message, version: t.version, active: t.active })), "id");
  await upsert("est_product_tax", c.productTax.map((t) => ({ product_id: t.productId, uf: t.uf, ncm: t.ncm.replace(/\D/g, "") || null, cfop: t.cfop })), "product_id,uf");
  for (const n of c.auditNotes) {
    const key = Object.keys(after.idempotency).find((k) => k.startsWith("auditoria:"));
    const { error } = await supabase!.rpc("est_post_audit_note", {
      p: { id: n.id, companyId: n.companyId, locationId: n.locationId, direction: n.direction, reason: n.reason, justification: n.justification, idempotencyKey: key?.slice("auditoria:".length) ?? n.id, items: n.items },
    });
    if (error) throw toError(error);
  }
  const together = hasServerChanges(c.server);
  if (together) {
    const { error } = await supabase!.rpc("est_apply_changes", { p: { ...c.server, audit: c.audit } });
    if (error) throw toError(error);
  }
  if (c.exports.length) {
    const user = (await supabase!.auth.getUser()).data.user?.id;
    const { error } = await supabase!.from("est_exports").insert(c.exports.map((e) => ({ user_id: user, company_id: after.companies.some((x) => x.id === e.companyId) ? e.companyId : null, screen: e.screen, format: e.format, row_count: e.rows })));
    if (error) console.warn("Exportação não registrada:", error.message);
  }
  if (c.audit.length && !together) {
    const user = (await supabase!.auth.getUser()).data.user?.id;
    const known = new Set(after.companies.map((x) => x.id));
    const { error } = await supabase!.from("est_audit_log").insert(c.audit.map((a) => ({ user_id: user, company_id: a.companyId && known.has(a.companyId) ? a.companyId : null, action: a.action, ref: a.ref, detail: a.detail ?? null })));
    if (error) console.warn("Auditoria não registrada:", error.message);
  }
}
