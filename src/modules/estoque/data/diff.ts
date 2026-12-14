// Compara o banco antes e depois de uma operação e diz o que precisa ser gravado no Supabase.
import { DomainError } from "../domain/core";
import type { AuditEntry, AuditNote, Db, ListItem, Location, Product, ProductTax, Supplier, TaxType } from "../domain/types";

export interface Changes {
  products: Product[];
  lists: ListItem[];
  suppliers: Supplier[];
  locations: Location[];
  taxTypes: TaxType[];
  productTax: ProductTax[];
  auditNotes: AuditNote[];
  audit: AuditEntry[];
}

/** Coleções que mudam só como efeito de uma nota de auditoria (quem grava é o servidor). */
const BY_NOTE = new Set<keyof Db>(["serials", "serialHistory", "movements"]);
const WRITABLE = new Set<keyof Db>(["products", "lists", "suppliers", "locations", "taxTypes", "productTax", "auditNotes", "audit", "idempotency", "seq"]);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const notLinked = () => new DomainError("nao_ligado", "Essa função ainda não está ligada ao banco. Nada foi gravado.");

function changed<T>(before: T[], after: T[], key: (x: T) => string): T[] {
  const old = new Map(before.map((x) => [key(x), x]));
  const now = new Set(after.map(key));
  if ([...old.keys()].some((k) => !now.has(k))) throw notLinked(); // nada é apagado
  return after.filter((x) => !same(old.get(key(x)), x));
}

export function diffDb(before: Db, after: Db): Changes {
  const auditNotes = changed(before.auditNotes, after.auditNotes, (x) => x.id);
  for (const k of Object.keys(after) as (keyof Db)[]) {
    if (WRITABLE.has(k) || same(before[k], after[k])) continue;
    if (!(BY_NOTE.has(k) && auditNotes.length > 0)) throw notLinked();
  }
  return {
    auditNotes,
    lists: changed(before.lists, after.lists, (x) => x.id),
    suppliers: changed(before.suppliers, after.suppliers, (x) => x.id),
    products: changed(before.products, after.products, (x) => x.id),
    locations: changed(before.locations, after.locations, (x) => x.id),
    taxTypes: changed(before.taxTypes, after.taxTypes, (x) => x.id),
    productTax: changed(before.productTax, after.productTax, (x) => `${x.productId}|${x.uf}`),
    // a nota de auditoria já registra a própria auditoria no servidor
    audit: auditNotes.length ? [] : after.audit.slice(before.audit.length),
  };
}
