// Regra de ICMS na venda (origem RS), informada pelo usuário em 16/12/2026. Confirmar com o contador.
// Imobilizado: CST 41 (não tributado), tudo zerado. Mercadoria para revenda: CST 51 (diferimento).
import { round2 } from "./core";
import type { Db, Invoice, Product } from "./types";

export const ORIGIN_UF = "RS";
export const SALE_RULES = {
  imobilizado: { cst: "41", cfop: "551", rate: 0, deferral: 0, cbenef: "RS051514" },
  revenda: { cst: "51", cfop: "102", rate: 17, deferral: 29.4118, cbenef: "RS5052158" },
} as const;

export const isFixedAsset = (p: Product) => p.recordType === "C" || !!p.fiscal?.assetTable;

export function saleTax(product: Product, customerUf: string | undefined, value: number) {
  const kind = isFixedAsset(product) ? "imobilizado" as const : "revenda" as const;
  const r = SALE_RULES[kind];
  const base = r.rate ? round2(value) : 0;
  // ICMS devido = BC x alíquota, menos a parte diferida (17% com 29,4118% de diferimento = 12%)
  const icms = round2((base * r.rate * (100 - r.deferral)) / 10000);
  return { kind, cst: r.cst, cfop: `${customerUf === ORIGIN_UF ? "5" : "6"}${r.cfop}`, base, rate: r.rate, deferral: r.deferral, icms, cbenef: r.cbenef };
}

/** Aplica a regra aos itens de uma nota de venda e devolve o total de ICMS e a base de mercadoria de revenda. */
export function applySaleTax(db: Db, inv: Invoice) {
  const uf = db.customers.find((c) => c.id === inv.customerId)?.uf;
  let icms = 0, resale = 0;
  for (const it of inv.items) {
    const product = db.products.find((p) => p.id === it.productId);
    if (!product) continue;
    const t = saleTax(product, uf, it.qty * it.unitValue);
    Object.assign(it, { cfop: t.cfop, cst: t.cst, cbenef: t.cbenef, icmsBase: t.base, icmsRate: t.rate, icmsDeferral: t.deferral, icms: t.icms });
    icms += t.icms;
    if (t.kind === "revenda") resale += it.qty * it.unitValue;
  }
  return { icms: round2(icms), resale: round2(resale) };
}
