// Cadastro de produtos: rótulos, tabela de origem da mercadoria, saldo e listas (grupo, categoria, centro de receitas).
import { DomainError, audit, balance, nextId } from "./core";
import { stockPosition } from "./stock";
import type { Db, Id, ListItem, ListKind, Product, ProductExtra } from "./types";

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

export const emptyProduct = (): Product => ({
  id: "", code: "", name: "", unit: "UN", recordType: "P", klass: "equipamento", requiresSerial: true, requiresIccid: false,
  warrantyMonths: 0, ncm: "", active: true, version: 1, kitComponents: [], fiscal: {},
});

/** Cópia para cadastrar um produto parecido: o código é único, então volta em branco. */
export const duplicateProduct = (src: Product): Product => ({
  ...structuredClone(src), id: "", code: "", name: `${src.name} (cópia)`, active: true, version: 1,
});

export const SPEC_SUGGESTIONS = ["Canais", "Inteligência artificial (IA)", "Câmera", "Armazenamento", "Conectividade", "Resolução", "Alimentação", "Compatibilidade"];

export type ExtraMeta = Pick<ProductExtra, "role" | "slotType" | "connector" | "ai" | "useCases">;

/** Guarda (ou apaga, se ficou vazio) a descrição, as características e a ficha de compatibilidade do produto. */
export function saveProductExtra(db: Db, productId: Id, description: string, specs: { name: string; value: string }[], meta: ExtraMeta = {}) {
  const clean = specs.map((s) => ({ name: s.name.trim(), value: s.value.trim() })).filter((s) => s.name && s.value);
  const rest = db.productExtras.filter((x) => x.id !== productId);
  const m: ExtraMeta = {};
  if (meta.role) {
    m.role = meta.role;
    if (meta.role === "equipamento") { if (meta.slotType) m.slotType = meta.slotType; if (meta.ai) m.ai = true; }
    else { if (meta.connector) m.connector = meta.connector; if (meta.useCases?.length) m.useCases = meta.useCases; }
  }
  db.productExtras = description.trim() || clean.length || m.role ? [...rest, { id: productId, description: description.trim(), specs: clean, ...m }] : rest;
}

export const listName = (db: Db, id: Id | undefined) => db.lists.find((x) => x.id === id)?.name ?? "—";

/** Quantidade física nas empresas em vista. */
export function productQty(db: Db, productId: Id, companyIds: Id[]): number {
  const p = db.products.find((x) => x.id === productId);
  if (!p) return 0;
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
