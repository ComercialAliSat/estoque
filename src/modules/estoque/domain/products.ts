// Cadastro de produtos: rótulos, tabela de origem da mercadoria, saldo e listas (grupo, categoria, centro de receitas).
import { DomainError, audit, balance, nextId } from "./core";
import { isKit, kitAvailable } from "./kits";
import { stockPosition } from "./stock";
import type { Db, Id, ListItem, ListKind, Product } from "./types";

export const PRODUCT_TYPES: Record<Product["recordType"], string> = {
  P: "Produto para venda",
  M: "Material de consumo",
  S: "Serviços",
  C: "Ativo imobilizado",
};

export const LIST_KINDS: Record<ListKind, string> = {
  grupo: "Grupos",
  categoria: "Categorias",
  centro_receita: "Centros de receita",
};

/** Origem da mercadoria: primeiro dígito do CST/CSOSN do ICMS (tabela A do Convênio s/nº de 1970). */
export const ORIGINS: [string, string][] = [
  ["0", "Nacional"],
  ["1", "Estrangeira, importação direta"],
  ["2", "Estrangeira, adquirida no mercado interno"],
  ["3", "Nacional com conteúdo de importação acima de 40% até 70%"],
  ["4", "Nacional produzida conforme processos produtivos básicos"],
  ["5", "Nacional com conteúdo de importação até 40%"],
  ["6", "Estrangeira, importação direta, sem similar nacional (lista CAMEX) e gás natural"],
  ["7", "Estrangeira, mercado interno, sem similar nacional (lista CAMEX) e gás natural"],
  ["8", "Nacional com conteúdo de importação acima de 70%"],
];

/** Ordem dos códigos como a pessoa lê: P-2 antes de P-10, P-99 antes de P-100. */
export const byCode = (a: Product, b: Product) => a.code.localeCompare(b.code, "pt-BR", { numeric: true, sensitivity: "base" });

export const emptyProduct = (): Product => ({
  id: "", code: "", name: "", unit: "UN", recordType: "P", klass: "equipamento", requiresSerial: true, requiresIccid: false,
  warrantyMonths: 0, ncm: "", active: true, version: 1, kitComponents: [], fiscal: {},
});

/** Cópia para cadastrar um produto parecido: o código é único, então volta em branco. */
export const duplicateProduct = (src: Product): Product => ({
  ...structuredClone(src), id: "", code: "", name: `${src.name} (cópia)`, active: true, version: 1,
});

export const SPEC_SUGGESTIONS = ["Canais", "Inteligência artificial (IA)", "Câmera", "Armazenamento", "Conectividade", "Resolução", "Alimentação", "Compatibilidade"];

/** Guarda (ou apaga, se ficou vazio) a descrição, as características e os produtos compatíveis. */
export function saveProductExtra(db: Db, productId: Id, description: string, specs: { name: string; value: string }[], compatible: Id[] = []) {
  const clean = specs.map((s) => ({ name: s.name.trim(), value: s.value.trim() })).filter((s) => s.name && s.value);
  const comp = [...new Set(compatible)].filter((x) => x !== productId);
  const rest = db.productExtras.filter((x) => x.id !== productId);
  db.productExtras = description.trim() || clean.length || comp.length
    ? [...rest, { id: productId, description: description.trim(), specs: clean, ...(comp.length ? { compatible: comp } : {}) }] : rest;
}

/** Compatíveis com o produto: os que ele lista e os que listam ele. */
export function compatibleWith(db: Db, productId: Id): Product[] {
  const own = db.productExtras.find((x) => x.id === productId)?.compatible ?? [];
  const ids = new Set([...own, ...db.productExtras.filter((x) => x.compatible?.includes(productId)).map((x) => x.id)]);
  return db.products.filter((x) => ids.has(x.id));
}

export const listName = (db: Db, id: Id | undefined) => db.lists.find((x) => x.id === id)?.name ?? "—";

/** Quantidade física nas empresas em vista. */
export function productQty(db: Db, productId: Id, companyIds: Id[]): number {
  const p = db.products.find((x) => x.id === productId);
  if (!p) return 0;
  // kit: quantos dá para montar, mais os que já foram montados com série própria
  if (isKit(p)) return companyIds.reduce((a, c) => a + kitAvailable(db, c, productId), 0) + db.serials.filter((s) => s.productId === productId && s.locationId && companyIds.includes(s.ownerCompanyId)).length;
  if (p.requiresSerial) return stockPosition(db, companyIds).filter((r) => r.productId === productId).reduce((a, r) => a + r.physical, 0);
  return companyIds.reduce((a, c) => a + balance(db, c, productId), 0);
}

export function setProductActive(db: Db, id: Id, active: boolean, by: string) {
  const p = db.products.find((x) => x.id === id);
  if (!p) throw new DomainError("produto", "Produto não encontrado.");
  p.active = active;
  audit(db, by, active ? "produto.reativado" : "produto.inativado", id);
}

export function saveListItem(db: Db, item: { id?: Id; kind: ListKind; name: string; active?: boolean }, by: string): ListItem {
  const name = item.name.trim();
  if (!name) throw new DomainError("nome", "Informe o nome.");
  if (db.lists.some((x) => x.kind === item.kind && x.id !== item.id && x.name.toLowerCase() === name.toLowerCase())) {
    throw new DomainError("repetido", "Já existe um item com esse nome.");
  }
  let cur = item.id ? db.lists.find((x) => x.id === item.id) : undefined;
  if (cur) Object.assign(cur, { name, active: item.active ?? cur.active });
  else {
    cur = { id: nextId(db, "lst"), kind: item.kind, name, active: true };
    db.lists.push(cur);
  }
  audit(db, by, "lista.salva", cur.id, undefined, `${item.kind}: ${name}`);
  return cur;
}
