import { beforeEach, describe, expect, it } from "vitest";
import { createSeedDb, ADMIN, OPER, TRAXOR } from "../data/seed";
import { postAuditNote, type NewAuditNote } from "./adjustments";
import { balance, findSerial } from "./core";
import type { AuditNoteItem, Db } from "./types";

let db: Db;
let dep: string;
let productId: string;
const item = (serials: string[]): AuditNoteItem => ({ productId, serials, qty: serials.length, unitCost: 100, cfop: "", cst: "", icms: 10, ipi: 0, pis: 0, cofins: 0 });
const note = (key: string, patch: Partial<NewAuditNote> = {}): NewAuditNote => ({
  companyId: TRAXOR, direction: "entrada", reason: "saldo_inicial", justification: "Balanço", locationId: dep, items: [item(["AUD1", "AUD2"])], idempotencyKey: key, ...patch,
});

beforeEach(() => {
  db = createSeedDb();
  dep = db.locations.find((l) => l.companyId === TRAXOR && l.type === "deposito")!.id;
  productId = db.products.find((p) => p.requiresSerial)!.id;
});

describe("nota de auditoria", () => {
  it("entrada de saldo inicial cria séries com custo, sem repetir no clique duplo", () => {
    const before = balance(db, TRAXOR, productId);
    const n = postAuditNote(db, note("a"), ADMIN);
    expect(postAuditNote(db, note("a"), ADMIN)).toEqual(n);
    expect(balance(db, TRAXOR, productId)).toBe(before + 2);
    expect(findSerial(db, "AUD1")).toMatchObject({ cost: 100, commercial: "disponivel", locationId: dep });
    expect(db.movements.filter((m) => m.refId === n.id).every((m) => m.kind === "abertura")).toBe(true);
  });
  it("saída manual baixa a série e ela pode voltar (garantia)", () => {
    postAuditNote(db, note("a"), ADMIN);
    const before = balance(db, TRAXOR, productId);
    postAuditNote(db, note("b", { direction: "saida", reason: "garantia", items: [item(["AUD1"])] }), ADMIN);
    expect(balance(db, TRAXOR, productId)).toBe(before - 1);
    expect(findSerial(db, "AUD1")).toMatchObject({ commercial: "baixado", locationId: null });
    postAuditNote(db, note("c", { reason: "garantia", items: [item(["AUD1"])] }), ADMIN);
    expect(balance(db, TRAXOR, productId)).toBe(before);
  });
  it("recusa série repetida, falta de justificativa e quem não é administrador, sem gravar nada", () => {
    const serials = db.serials.length;
    expect(() => postAuditNote(db, note("x", { items: [item(["NOVA1"]), item(["NOVA1"])] }), ADMIN)).toThrow(/repetida/);
    expect(() => postAuditNote(db, note("y", { justification: " " }), ADMIN)).toThrow(/Justificativa/);
    expect(() => postAuditNote(db, note("z"), OPER)).toThrow(/administradores/);
    expect(db.serials.length).toBe(serials);
    expect(db.auditNotes).toHaveLength(0);
  });
});
