// Compara o banco antes e depois de uma operação e diz o que precisa ser gravado no Supabase.
import { DomainError } from "../domain/core";
import type { AuditEntry, AuditNote, Company, Db, ExportLog, ListItem, Location, Movement, Product, ProductTax, Profile, Serial, SerialHistory, Supplier, TaxType } from "../domain/types";

/** Coleções guardadas como documentos (tabela est_docs). */
export const DOC_COLLECTIONS = [
  "services", "customers", "inbounds", "costAdjustments", "orders", "imports", "motherCodes", "invoices", "outbounds", "transfers",
  "losses", "reservations", "returns", "contracts", "workOrders", "assists", "kitOrders", "chips", "links", "inventories", "events",
  "decisions", "hcontrol", "difalRules", "assetTaxRows", "productExtras",
] as const;
/** Configurações únicas, também em est_docs (collection "config"). */
export const CONFIG_KEYS = ["params", "areaTemplates"] as const;

export interface Doc {
  collection: string;
  id: string;
  companyId: string | null;
  data: unknown;
}
export type SerialChange = Serial & { prev: { locationId: string | null; commercial: string } | null };

export interface Changes {
  products: Product[];
  lists: ListItem[];
  suppliers: Supplier[];
  locations: Location[];
  taxTypes: TaxType[];
  productTax: ProductTax[];
  auditNotes: AuditNote[];
  audit: AuditEntry[];
  exports: ExportLog[];
  // gravados juntos, numa transação só, pela função est_apply_changes
  server: {
    docs: Doc[];
    deletes: { collection: string; id: string }[];
    serials: SerialChange[];
    history: SerialHistory[];
    movements: Movement[];
    companies: Company[];
    profiles: Profile[];
    deletedProfiles: string[];
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const blocked = (what: string) => new DomainError("nao_permitido", `${what} Nada foi gravado.`);

function split<T>(before: T[], after: T[], key: (x: T) => string) {
  const old = new Map(before.map((x) => [key(x), x]));
  const now = new Set(after.map(key));
  return {
    old,
    changed: after.filter((x) => !same(old.get(key(x)), x)),
    removed: [...old.keys()].filter((k) => !now.has(k)),
  };
}

/** Cadastros que nunca são apagados (só inativados). */
function keep<T>(before: T[], after: T[], key: (x: T) => string): T[] {
  const r = split(before, after, key);
  if (r.removed.length) throw blocked("Este cadastro não pode ser apagado, só inativado.");
  return r.changed;
}

/** Razão e histórico só crescem. */
function appended<T extends { id: string }>(before: T[], after: T[]): T[] {
  const r = split(before, after, (x) => x.id);
  if (r.removed.length || r.changed.some((x) => r.old.has(x.id))) throw blocked("Movimentações não podem ser alteradas nem apagadas.");
  return r.changed;
}

export function diffDb(before: Db, after: Db): Changes {
  const auditNotes = keep(before.auditNotes, after.auditNotes, (x) => x.id);
  // Com nota de auditoria, quem grava séries e movimentos é a função da própria nota.
  const byNote = auditNotes.length > 0;

  const docs: Doc[] = [];
  const deletes: Changes["server"]["deletes"] = [];
  for (const collection of DOC_COLLECTIONS) {
    const r = split(before[collection] as { id: string }[], after[collection] as { id: string }[], (x) => x.id);
    docs.push(...r.changed.map((x) => ({ collection, id: x.id, companyId: (x as { companyId?: string }).companyId ?? null, data: x })));
    deletes.push(...r.removed.map((id) => ({ collection, id })));
  }
  for (const k of CONFIG_KEYS) {
    if (!same(before[k], after[k])) docs.push({ collection: "config", id: k, companyId: null, data: after[k] });
  }

  const profiles = split(before.profiles, after.profiles, (x) => x.id);
  if (profiles.changed.some((x) => !profiles.old.has(x.id))) throw blocked("Criar um login novo ainda é feito no painel do Supabase.");
  const companies = split(before.companies, after.companies, (x) => x.id);
  if (companies.removed.length || companies.changed.some((x) => !companies.old.has(x.id))) throw blocked("Empresas não são criadas nem apagadas por aqui.");

  const serials = split(before.serials, after.serials, (x) => x.id);
  if (serials.removed.length) throw blocked("Número de série não pode ser apagado.");

  return {
    auditNotes,
    exports: after.exports.slice(before.exports.length),
    lists: keep(before.lists, after.lists, (x) => x.id),
    suppliers: keep(before.suppliers, after.suppliers, (x) => x.id),
    products: keep(before.products, after.products, (x) => x.id),
    locations: keep(before.locations, after.locations, (x) => x.id),
    taxTypes: keep(before.taxTypes, after.taxTypes, (x) => x.id),
    productTax: keep(before.productTax, after.productTax, (x) => `${x.productId}|${x.uf}`),
    server: {
      docs,
      deletes,
      serials: byNote ? [] : serials.changed.map((x) => {
        const o = serials.old.get(x.id);
        return { ...x, prev: o ? { locationId: o.locationId, commercial: o.commercial } : null };
      }),
      history: byNote ? [] : appended(before.serialHistory, after.serialHistory),
      movements: byNote ? [] : appended(before.movements, after.movements),
      companies: companies.changed,
      profiles: profiles.changed,
      deletedProfiles: profiles.removed,
    },
    // a nota de auditoria já registra a própria auditoria no servidor
    audit: byNote ? [] : after.audit.slice(before.audit.length),
  };
}

export const hasServerChanges = (s: Changes["server"]) => Object.values(s).some((v) => v.length > 0);
