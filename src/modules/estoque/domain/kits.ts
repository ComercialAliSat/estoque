// Kits: cadastro (dois ou mais produtos), disponibilidade calculada pelos componentes e inclusão na saída de venda.
// O kit não tem estoque próprio: os componentes ficam no estoque até a venda, que baixa cada um deles.
import { DomainError, atomic, audit, balance, mustSerial, nextId } from "./core";
import { addOutboundSerial, eligibilityProblem, mustOutbound } from "./sales";
import type { AuditNoteItem, Db, Id, Outbound, Product } from "./types";

export const isKit = (p: Product | undefined): boolean => !!p && p.klass === "kit" && p.kitComponents.length > 0;

const product = (db: Db, id: Id) => db.products.find((x) => x.id === id);
const deposits = (db: Db, companyId: Id) => db.locations.filter((l) => l.companyId === companyId && l.type === "deposito");

/** Unidades do componente que podem sair agora (séries elegíveis ou saldo nos depósitos). */
export function componentAvailable(db: Db, companyId: Id, productId: Id): number {
  if (product(db, productId)?.requiresSerial) return db.serials.filter((s) => s.productId === productId && !eligibilityProblem(db, s, companyId)).length;
  return deposits(db, companyId).reduce((a, l) => a + balance(db, companyId, productId, l.id), 0);
}

/** Quantos kits dá para montar com o estoque de hoje. */
export function kitAvailable(db: Db, companyId: Id, kitId: Id): number {
  const kit = product(db, kitId);
  if (!kit || !isKit(kit)) return 0;
  return Math.max(0, Math.min(...kit.kitComponents.map((c) => Math.floor(componentAvailable(db, companyId, c.productId) / c.qty))));
}

export interface KitInput {
  id?: Id;
  code: string;
  name: string;
  salePrice?: number;
  components: { productId: Id; qty: number }[];
}

export function saveKit(db: Db, input: KitInput, by: string): Product {
  const code = input.code.trim(), name = input.name.trim();
  if (!code || !name) throw new DomainError("nome", "Informe código e nome do kit.");
  if (db.products.some((x) => x.id !== input.id && x.code.toLowerCase() === code.toLowerCase())) throw new DomainError("repetido", "Código já existe.");
  const comps = input.components.filter((c) => c.productId);
  if (new Set(comps.map((c) => c.productId)).size < 2 || comps.length !== new Set(comps.map((c) => c.productId)).size) {
    throw new DomainError("kit", "Escolha dois ou mais produtos diferentes.");
  }
  if (comps.some((c) => !Number.isInteger(c.qty) || c.qty < 1)) throw new DomainError("qtd", "A quantidade de cada produto deve ser um número inteiro a partir de 1.");
  if (comps.some((c) => c.productId === input.id || !product(db, c.productId) || product(db, c.productId)!.klass === "kit" || product(db, c.productId)!.recordType === "S")) {
    throw new DomainError("componente", "Um kit não pode conter outro kit nem serviço.");
  }
  let kit = input.id ? product(db, input.id) : undefined;
  if (kit) Object.assign(kit, { code, name, salePrice: input.salePrice, kitComponents: comps });
  else {
    kit = {
      id: nextId(db, "prod"), code, name, unit: "UN", recordType: "P", klass: "kit", requiresSerial: false, requiresIccid: false,
      warrantyMonths: 0, ncm: "", active: true, version: 1, salePrice: input.salePrice, kitComponents: comps, fiscal: {},
    };
    db.products.push(kit);
  }
  audit(db, by, "kit.salvo", kit.id);
  return kit;
}

/** Divide o preço do kit entre as unidades, proporcional ao preço de venda de cada componente. */
function splitPrice(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, w) => a + w, 0);
  const cents = Math.round(total * 100);
  const out = weights.map((w) => Math.floor((cents * w) / sum));
  if (out.length) out[out.length - 1] += cents - out.reduce((a, v) => a + v, 0);
  return out.map((v) => v / 100);
}

/** Coloca kits na saída: separa sozinho as séries (mais antigas primeiro) e as quantidades de cada componente. */
export function addKitToOutbound(db: Db, outboundId: Id, kitId: Id, qty: number, unitPrice: number) {
  atomic(db, () => {
    const o = mustOutbound(db, outboundId);
    if (o.kind !== "venda") throw new DomainError("kit", "Kit só entra em saída de venda.");
    if (o.status !== "rascunho" && o.status !== "separada") throw new DomainError("estado", "Saída já avançou.");
    const kit = product(db, kitId);
    if (!kit || !isKit(kit)) throw new DomainError("kit", "Escolha um kit.");
    if (!Number.isInteger(qty) || qty < 1) throw new DomainError("qtd", "Informe a quantidade de kits.");

    const serials: string[] = [];
    const materials: { productId: Id; qty: number }[] = [];
    for (const c of kit.kitComponents) {
      const need = c.qty * qty;
      const p = product(db, c.productId)!;
      if (p.requiresSerial) {
        const free = db.serials
          .filter((s) => s.productId === p.id && !o.serials.includes(s.serial) && !eligibilityProblem(db, s, o.companyId, o.reservationRef))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.serial.localeCompare(b.serial));
        if (free.length < need) throw new DomainError("componente", `Estoque insuficiente de ${p.name}: precisa de ${need}, há ${free.length}.`);
        serials.push(...free.slice(0, need).map((s) => s.serial));
      } else {
        const have = componentAvailable(db, o.companyId, p.id) - materialQty(o, p.id);
        if (have < need) throw new DomainError("componente", `Estoque insuficiente de ${p.name}: precisa de ${need}, há ${have}.`);
        materials.push({ productId: p.id, qty: need });
      }
    }

    const weightOf = (id: Id) => product(db, id)?.salePrice || 1;
    const weights = [...serials.map((s) => weightOf(mustSerial(db, s).productId)), ...materials.map((m) => weightOf(m.productId) * m.qty)];
    const values = splitPrice(unitPrice * qty, weights);
    serials.forEach((s, i) => addOutboundSerial(db, o.id, s, values[i]));
    o.kits = [...(o.kits ?? []), { kitProductId: kitId, qty, price: unitPrice, serials, materials: materials.map((m, i) => ({ ...m, value: values[serials.length + i] })) }];
  });
}

export function removeKitFromOutbound(db: Db, outboundId: Id, index: number) {
  const o = mustOutbound(db, outboundId);
  if (o.status !== "rascunho" && o.status !== "separada") throw new DomainError("estado", "Saída já avançou.");
  const k = o.kits?.[index];
  if (!k) return;
  o.serials = o.serials.filter((s) => !k.serials.includes(s));
  for (const s of k.serials) delete o.unitValue[s];
  o.kits = o.kits!.filter((_, i) => i !== index);
}

/** Troca a série separada automaticamente pela que foi realmente pega na prateleira. */
export function swapKitSerial(db: Db, outboundId: Id, oldSerial: string, code: string) {
  atomic(db, () => {
    const o = mustOutbound(db, outboundId);
    const k = o.kits?.find((x) => x.serials.includes(oldSerial));
    if (!k) throw new DomainError("kit", "Série não faz parte de um kit.");
    const next = mustSerial(db, code);
    if (next.productId !== mustSerial(db, oldSerial).productId) throw new DomainError("produto", "A nova série precisa ser do mesmo produto.");
    const value = o.unitValue[oldSerial] ?? 0;
    addOutboundSerial(db, o.id, next.serial, value);
    o.serials = o.serials.filter((s) => s !== oldSerial);
    delete o.unitValue[oldSerial];
    k.serials = k.serials.map((s) => (s === oldSerial ? next.serial : s));
  });
}

export function materialQty(o: Outbound, productId: Id): number {
  return (o.kits ?? []).flatMap((k) => k.materials).filter((m) => m.productId === productId).reduce((a, m) => a + m.qty, 0);
}

/** Entrada de um kit que já chegou montado: vira entrada de cada componente (o kit não tem saldo próprio). */
export function kitEntryItems(
  db: Db,
  input: { kitProductId: Id; kits: number; serials: Record<Id, string[]>; costs: Record<Id, number | undefined>; tax: Pick<AuditNoteItem, "cfop" | "cst" | "icms" | "ipi" | "pis" | "cofins"> },
): AuditNoteItem[] {
  const kit = product(db, input.kitProductId);
  if (!isKit(kit)) throw new DomainError("kit", "Escolha um kit.");
  if (!(Number.isInteger(input.kits) && input.kits > 0)) throw new DomainError("qtd_invalida", "Informe quantos kits.");
  return kit!.kitComponents.map((c) => {
    const part = product(db, c.productId)!;
    const qty = c.qty * input.kits;
    const serials = part.requiresSerial ? input.serials[c.productId] ?? [] : [];
    if (part.requiresSerial && serials.length !== qty) throw new DomainError("serie", `${part.name}: leia ${qty} série(s), há ${serials.length}.`);
    const unitCost = input.costs[c.productId];
    if (unitCost === undefined || !(unitCost >= 0)) throw new DomainError("preco", `${part.name}: informe o valor unitário.`);
    return { productId: c.productId, serials, qty, unitCost, ...input.tax };
  });
}
