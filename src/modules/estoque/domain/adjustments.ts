// Nota de auditoria: entrada ou saída manual de estoque, sem documento fiscal (balanço, garantia, troca).
// Valores e impostos são os digitados pela pessoa; o sistema não assume alíquota. Só administradores.
import { DomainError, audit, balance, findSerial, idempotent, nextId, normalizeCode, nowIso, postMovement, requireAdmin, round2, updateSerial } from "./core";
import type { AuditNote, AuditNoteItem, AuditNoteReason, Db, Id, Serial } from "./types";

export const AUDIT_NOTE_LABEL = "NOTA DE AUDITORIA, sem valor fiscal";

export const AUDIT_REASONS: Record<AuditNoteReason, { label: string; entrada: boolean; saida: boolean }> = {
  saldo_inicial: { label: "Saldo inicial (balanço)", entrada: true, saida: false },
  acerto: { label: "Acerto de contagem", entrada: true, saida: true },
  garantia: { label: "Garantia", entrada: true, saida: true },
  troca: { label: "Troca ou substituição", entrada: true, saida: true },
  outro: { label: "Outro", entrada: true, saida: true },
};

export function itemTotals(it: AuditNoteItem) {
  const qty = it.serials.length || it.qty;
  const value = round2(qty * it.unitCost);
  const tax = round2(((it.icms + it.ipi + it.pis + it.cofins) * value) / 100);
  return { qty, value, tax };
}

export interface NewAuditNote {
  companyId: Id;
  direction: AuditNote["direction"];
  reason: AuditNoteReason;
  justification: string;
  locationId: Id;
  items: AuditNoteItem[];
  idempotencyKey: string;
}

/** Por que a série não pode entrar (null = pode). Série nova pode; série fora do estoque pode voltar. */
export function entryProblem(db: Db, serial: string, companyId: Id, productId: Id): string | null {
  const s = findSerial(db, serial);
  if (!s) return null;
  if (s.locationId) return "já está no estoque";
  if (s.ownerCompanyId !== companyId) return "pertence à outra empresa";
  // Produto só pode ser corrigido se a série nasceu e só andou por nota de auditoria.
  if (s.productId !== productId && db.movements.some((m) => m.serialId === s.id && m.refType !== "auditoria")) return "está cadastrada em outro produto";
  return null;
}

/** Por que a série não pode sair (null = pode). Comodato e reserva têm fluxo próprio. */
export function exitProblem(db: Db, serial: string, companyId: Id): string | null {
  const s = findSerial(db, serial);
  if (!s) return "não está cadastrada";
  if (s.ownerCompanyId !== companyId) return "pertence à outra empresa";
  if (!s.locationId) return "não está no estoque";
  if (s.commercial === "comodato") return "está em comodato (use o retorno do contrato)";
  if (s.commercial === "reservado") return "está reservada (libere a reserva)";
  if (s.commercial === "em_transito") return "está em trânsito";
  return null;
}

export function postAuditNote(db: Db, input: NewAuditNote, by: string): AuditNote {
  return idempotent(db, `auditoria:${input.idempotencyKey}`, () => {
    requireAdmin(db, by, "lançar nota de auditoria");
    const { companyId, direction, locationId } = input;
    if (!AUDIT_REASONS[input.reason]?.[direction]) throw new DomainError("motivo", "Motivo não vale para este sentido.");
    if (!input.justification.trim()) throw new DomainError("motivo", "Justificativa obrigatória.");
    if (!db.locations.some((l) => l.id === locationId && l.companyId === companyId)) throw new DomainError("local", "Escolha o local da empresa.");
    if (input.items.length === 0) throw new DomainError("vazio", "Adicione ao menos um item.");

    const note: AuditNote = {
      id: nextId(db, "na"),
      number: `AUD-${String(db.auditNotes.length + 1).padStart(4, "0")}`,
      companyId, direction, reason: input.reason, justification: input.justification.trim(), locationId,
      items: [], createdAt: nowIso(), by,
    };
    const kind = input.reason === "saldo_inicial" ? "abertura" : "ajuste";
    const seen = new Set<string>();

    input.items.forEach((raw, i) => {
      const product = db.products.find((p) => p.id === raw.productId);
      if (!product) throw new DomainError("produto", "Produto não encontrado.");
      if ([raw.unitCost, raw.icms, raw.ipi, raw.pis, raw.cofins].some((n) => !Number.isFinite(n) || n < 0)) {
        throw new DomainError("valor", "Valores e alíquotas não podem ser negativos.");
      }
      const item: AuditNoteItem = { ...raw, serials: raw.serials.map(normalizeCode).filter(Boolean) };
      if (product.requiresSerial && item.serials.length === 0) throw new DomainError("serie", `${product.name}: leia as séries.`);
      if (!product.requiresSerial) item.serials = [];
      else item.qty = item.serials.length;
      if (!(item.qty > 0)) throw new DomainError("qtd_invalida", `${product.name}: informe a quantidade.`);
      const move = (serialId: Id | undefined, qty: number, from: Id | null, to: Id | null, key: string) =>
        postMovement(db, {
          companyId, productId: product.id, serialId, qty, kind, fromLocationId: from, toLocationId: to,
          outcome: to ? undefined : "ajuste", refType: "auditoria", refId: note.id, idempotencyKey: `${note.id}:${key}`,
          reason: note.justification, by,
        });

      if (!product.requiresSerial) {
        if (direction === "saida" && balance(db, companyId, product.id, locationId) < item.qty) {
          throw new DomainError("saldo", `${product.name}: saldo insuficiente no local.`);
        }
        move(undefined, item.qty, direction === "saida" ? locationId : null, direction === "entrada" ? locationId : null, `item${i}`);
      }

      for (const code of item.serials) {
        if (seen.has(code)) throw new DomainError("serie_repetida", `Série ${code} repetida na nota.`);
        seen.add(code);
        if (direction === "entrada") {
          const problem = entryProblem(db, code, companyId, product.id);
          if (problem) throw new DomainError("serie", `Série ${code} ${problem}.`);
          let s = findSerial(db, code);
          if (!s) {
            s = {
              id: nextId(db, "ser"), serial: code, productId: product.id, ownerCompanyId: companyId, locationId: null,
              custody: "", commercial: "baixado", technical: "bom", cost: null, purchasePrice: null,
              allocatedCost: 0, assignedCost: 0, costStatus: "definitivo", createdAt: nowIso(),
            } satisfies Serial;
            db.serials.push(s);
          }
          s.productId = product.id;
          s.purchasePrice = item.unitCost;
          s.allocatedCost = 0;
          s.assignedCost = 0;
          s.costStatus = "definitivo";
          const place = db.locations.find((l) => l.id === locationId)!;
          const quarantine = place.type === "quarentena";
          updateSerial(db, s, {
            locationId, commercial: "disponivel", custody: place.name, cost: item.unitCost,
            ...(quarantine ? { technical: "quarentena" as const } : {}),
          }, by, note.id);
          move(s.id, 1, null, locationId, code);
        } else {
          const problem = exitProblem(db, code, companyId);
          if (problem) throw new DomainError("serie", `Série ${code} ${problem}.`);
          const s = findSerial(db, code)!;
          if (s.productId !== product.id) throw new DomainError("serie", `Série ${code} é de outro produto.`);
          move(s.id, 1, s.locationId, null, code);
          updateSerial(db, s, { locationId: null, commercial: "baixado", custody: AUDIT_REASONS[input.reason].label }, by, note.id);
        }
      }
      note.items.push(item);
    });

    db.auditNotes.push(note);
    audit(db, by, `auditoria.${direction}`, note.id, companyId, note.justification);
    return note;
  });
}
