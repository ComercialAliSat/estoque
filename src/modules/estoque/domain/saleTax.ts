// Regras de ICMS na venda e na remessa para troca/substituição (origem RS), informadas pelo usuário em 16/12/2026.
// Confirmar com o contador.
import { round2 } from "./core";
import type { Company, Db, Invoice, Product } from "./types";

export const ORIGIN_UF = "RS";
export const SALE_RULES = {
  imobilizado: { cst: "41", cfop: "551", rate: 0, deferral: 0, cbenef: "RS051514" },
  revenda: { cst: "51", cfop: "102", rate: 17, deferral: 29.4118, cbenef: "RS052158" },
} as const;

export const EXCHANGE_RULES = {
  imobilizado: { cst: "41", cfop: "949" },
  revenda: { cst: "00", cfop: "949" },
} as const;

/** Alíquota do ICMS na saída do RS: 17% dentro; fora, 12% (MG, PR, RJ, SC, SP) ou 7%; importado (origem 1, 2, 3 ou 8) 4%. */
export function stateRate(product: Product, customerUf: string | undefined): number {
  if (customerUf === ORIGIN_UF) return 17;
  if (["1", "2", "3", "8"].includes(product.fiscal?.origin ?? "")) return 4;
  return ["MG", "PR", "RJ", "SC", "SP"].includes(customerUf ?? "") ? 12 : 7;
}

/** Remessa para troca/substituição: ICMS zero nos dois casos; na revenda a alíquota aparece na nota. */
export function exchangeTax(product: Product, customerUf: string | undefined, value: number, resaleOnly = false) {
  const kind = isFixedAsset(product, resaleOnly) ? "imobilizado" as const : "revenda" as const;
  const r = EXCHANGE_RULES[kind];
  const rate = kind === "revenda" ? stateRate(product, customerUf) : 0;
  return { kind, cst: r.cst, cfop: `${customerUf === ORIGIN_UF ? "5" : "6"}${r.cfop}`, base: rate ? round2(value) : 0, rate, deferral: 0, icms: 0, cbenef: "" };
}

export const isFixedAsset = (p: Product, resaleOnly = false) => !resaleOnly && (p.recordType === "C" || !!p.fiscal?.assetTable);

/** Tipo mostrado: na TRAXOR o imobilizado (C) aparece como produto para venda (P). */
export const shownType = (p: Product, resaleOnly: boolean): Product["recordType"] => (resaleOnly && p.recordType === "C" ? "P" : p.recordType);

/** Na TRAXOR todos os produtos são para venda (nunca ativo imobilizado), qualquer que seja o tipo gravado no cadastro. */
export const isResaleOnly = (company: Pick<Company, "name"> | null | undefined) => /traxor/i.test(company?.name ?? "");

export function saleTax(product: Product, customerUf: string | undefined, value: number, resaleOnly = false) {
  const kind = isFixedAsset(product, resaleOnly) ? "imobilizado" as const : "revenda" as const;
  const r = SALE_RULES[kind];
  const base = r.rate ? round2(value) : 0;
  // ICMS devido = BC x alíquota, menos a parte diferida (17% com 29,4118% de diferimento = 12%)
  const icms = round2((base * r.rate * (100 - r.deferral)) / 10000);
  return { kind, cst: r.cst, cfop: `${customerUf === ORIGIN_UF ? "5" : "6"}${r.cfop}`, base, rate: r.rate, deferral: r.deferral, icms, cbenef: r.cbenef };
}

/** Aplica a regra aos itens de uma nota de venda (ou de troca) e devolve o total de ICMS e a base de mercadoria de revenda. */
export function applySaleTax(db: Db, inv: Invoice, exchange = false) {
  const uf = db.customers.find((c) => c.id === inv.customerId)?.uf;
  const resaleOnly = isResaleOnly(db.companies.find((c) => c.id === inv.companyId));
  let icms = 0, resale = 0;
  for (const it of inv.items) {
    const product = db.products.find((p) => p.id === it.productId);
    if (!product) continue;
    const t = (exchange ? exchangeTax : saleTax)(product, uf, it.qty * it.unitValue, resaleOnly);
    Object.assign(it, { cfop: t.cfop, cst: t.cst, cbenef: t.cbenef, icmsBase: t.base, icmsRate: t.rate, icmsDeferral: t.deferral, icms: t.icms });
    icms += t.icms;
    if (!exchange && t.kind === "revenda") resale += it.qty * it.unitValue;
  }
  return { icms: round2(icms), resale: round2(resale) };
}
