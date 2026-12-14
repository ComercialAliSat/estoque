// Importação: várias notas por processo, custos em R$ ou USD divididos entre os itens e lançamento no estoque pelo custo real.
import { DomainError, atomic, audit, nextId, requireAdmin, round2 } from "./core";
import { allocate } from "./costing";
import { createInbound, startConference, validateNfeKey } from "./inbound";
import type { Db, Id, ImportProcess } from "./types";

export const newImport = (companyId: Id): ImportProcess => ({
  id: "", companyId, invoiceNo: "", supplierId: "", currency: "USD", fx: 0, status: "aberto",
  costs: { freight: 0, insurance: 0, taxes: 0, expenses: 0 }, criterion: "valor", rateioClosed: false, eta: "", documents: [],
  reference: "", incoterm: "", modal: "", date: new Date().toISOString().slice(0, 10), notes: "", broker: "",
  swifts: [], invoices: [], costLines: [],
});

/** Câmbio pago: média ponderada das remessas (SWIFT); sem remessas, o valor digitado. */
export function paidRate(imp: ImportProcess): number {
  const s = (imp.swifts ?? []).filter((x) => x.amount > 0 && x.rate > 0);
  if (s.length === 0) return imp.fx;
  const total = s.reduce((a, x) => a + x.amount, 0);
  return Math.round((s.reduce((a, x) => a + x.amount * x.rate, 0) / total) * 1e6) / 1e6;
}

export interface LandedLine {
  noteId: Id;
  index: number;
  productId: Id;
  qty: number;
  value: number; // mercadoria em R$
  extra: number; // custos rateados em R$
  total: number;
  unit: number;
}

export function landedCost(imp: ImportProcess): { lines: LandedLine[]; goods: number; extra: number; total: number } {
  const rate = imp.currency === "BRL" ? 1 : paidRate(imp);
  const lines: LandedLine[] = (imp.invoices ?? []).flatMap((n) =>
    n.items.map((it, index) => ({ noteId: n.id, index, productId: it.productId, qty: it.qty, value: round2(it.unitValue * it.qty * rate), extra: 0, total: 0, unit: 0 })),
  );
  const weight = (l: LandedLine) => (imp.invoices ?? []).find((n) => n.id === l.noteId)!.items[l.index].weight;
  for (const c of imp.costLines ?? []) {
    const value = round2(c.value * (c.currency === "BRL" ? 1 : rate));
    if (!value) continue;
    const targets = lines.filter((l) => !c.noteId || l.noteId === c.noteId);
    if (targets.length === 0) continue;
    const split = allocate(value, targets.map((l) => ({ id: `${l.noteId}:${l.index}`, qty: l.qty, value: l.value, weight: weight(l) * l.qty })), c.splitBy);
    for (const l of targets) l.extra = round2(l.extra + (split[`${l.noteId}:${l.index}`] ?? 0));
  }
  for (const l of lines) {
    l.total = round2(l.value + l.extra);
    l.unit = l.qty > 0 ? round2(l.total / l.qty) : 0;
  }
  const goods = round2(lines.reduce((a, l) => a + l.value, 0));
  const extra = round2(lines.reduce((a, l) => a + l.extra, 0));
  return { lines, goods, extra, total: round2(goods + extra) };
}

/** O que falta para fechar e lançar no estoque. */
export function importProblems(db: Db, imp: ImportProcess): string[] {
  const out: string[] = [];
  const notes = imp.invoices ?? [];
  if (!imp.invoiceNo.trim()) out.push("Informe o nº da invoice.");
  if (!imp.supplierId) out.push("Escolha o fornecedor.");
  if (!imp.destLocationId) out.push("Escolha o local de estoque que vai receber.");
  if (imp.currency !== "BRL" && !(paidRate(imp) > 0)) out.push("Informe o câmbio pago ao fornecedor (ou lance os SWIFTs).");
  if (!notes.some((n) => n.items.length > 0)) out.push("Adicione ao menos uma nota com itens.");
  const keys = new Set<string>();
  notes.forEach((n, i) => {
    const label = `Nota ${n.number || i + 1}`;
    if (!validateNfeKey(n.nfeKey)) out.push(`${label}: chave de acesso com 44 dígitos.`);
    else if (keys.has(n.nfeKey) || db.inbounds.some((x) => x.nfeKey === n.nfeKey.replace(/\s/g, "") && x.status !== "estornada")) out.push(`${label}: chave já lançada.`);
    keys.add(n.nfeKey);
    if (n.items.length === 0) out.push(`${label}: sem itens.`);
    if (n.items.some((it) => !it.productId)) out.push(`${label}: há item sem produto do cadastro.`);
    if (n.items.some((it) => !(it.qty > 0) || !(it.unitValue >= 0))) out.push(`${label}: quantidade ou valor inválido.`);
  });
  if ((imp.costLines ?? []).some((c) => !(c.value >= 0) || !c.description.trim())) out.push("Há custo sem descrição ou com valor inválido.");
  const lines = landedCost(imp).lines;
  for (const c of imp.costLines ?? []) {
    if (c.splitBy !== "peso" || !c.value) continue;
    const w = lines.filter((l) => !c.noteId || l.noteId === c.noteId).reduce((a, l) => a + (notes.find((n) => n.id === l.noteId)!.items[l.index].weight || 0), 0);
    if (!w) out.push(`Custo "${c.description}": divisão por peso exige o peso dos itens.`);
  }
  return out;
}

export function saveImport(db: Db, imp: ImportProcess, by: string): ImportProcess {
  if (!imp.reference?.trim() && !imp.invoiceNo.trim()) throw new DomainError("referencia", "Informe a referência ou o nº da invoice.");
  const cur = db.imports.find((x) => x.id === imp.id);
  if (cur?.rateioClosed) throw new DomainError("estado", "Importação já lançada no estoque; não pode ser alterada.");
  const next = { ...structuredClone(imp), fx: paidRate(imp), id: imp.id || nextId(db, "imp") };
  if (cur) Object.assign(cur, next);
  else db.imports.push(next);
  audit(db, by, "importacao.salva", next.id, next.companyId);
  return cur ?? next;
}

/** Cria uma entrada por nota, com o custo real como preço, já pronta para a leitura das séries. */
export function postImport(db: Db, imp: ImportProcess, by: string): ImportProcess {
  requireAdmin(db, by, "lançar importação no estoque");
  return atomic(db, () => {
    const saved = saveImport(db, imp, by);
    const problems = importProblems(db, saved);
    if (problems.length) throw new DomainError("importacao", problems[0]);
    const { lines } = landedCost(saved);
    for (const note of saved.invoices!) {
      const inbound = createInbound(db, {
        companyId: saved.companyId, supplierId: saved.supplierId, nfeKey: note.nfeKey, destLocationId: saved.destLocationId!, importId: saved.id,
        currency: "BRL", items: lines.filter((l) => l.noteId === note.id).map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unit, weight: note.items[l.index].weight })),
      }, by);
      startConference(db, inbound.id, by);
      inbound.conferenceBy = undefined; // qualquer conferente pode bipar
    }
    saved.rateioClosed = true;
    saved.status = "recebido";
    audit(db, by, "importacao.lancada", saved.id, saved.companyId);
    return saved;
  });
}
