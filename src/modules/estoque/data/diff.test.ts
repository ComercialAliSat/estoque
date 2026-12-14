import { describe, expect, it } from "vitest";
import { postAuditNote } from "../domain/adjustments";
import { diffDb } from "./diff";
import { ADMIN, createSeedDb, TRAXOR } from "./seed";

describe("o que vai para o banco", () => {
  it("produto novo é gravado; nada é apagado; função não ligada é recusada", () => {
    const before = createSeedDb();
    const after = structuredClone(before);
    after.products.push({ ...after.products[0], id: "novo", code: "NOVO" });
    expect(diffDb(before, after).products.map((p) => p.id)).toEqual(["novo"]);
    const gone = structuredClone(before);
    gone.products.pop();
    expect(() => diffDb(before, gone)).toThrow(/não está ligada/);
    const other = structuredClone(before);
    other.services.push({ ...other.services[0], id: "s_novo" });
    expect(() => diffDb(before, other)).toThrow(/não está ligada/);
  });
  it("séries e movimentos só passam junto de uma nota de auditoria", () => {
    const before = createSeedDb();
    const loose = structuredClone(before);
    loose.serials[0].commercial = "perdido";
    expect(() => diffDb(before, loose)).toThrow(/não está ligada/);
    const after = structuredClone(before);
    const product = after.products.find((p) => p.requiresSerial)!;
    const location = after.locations.find((l) => l.companyId === TRAXOR && l.type === "deposito")!;
    postAuditNote(after, { companyId: TRAXOR, direction: "entrada", reason: "saldo_inicial", justification: "x", locationId: location.id, idempotencyKey: "k", items: [{ productId: product.id, serials: ["DIF1"], qty: 1, unitCost: 1, cfop: "", cst: "", icms: 0, ipi: 0, pis: 0, cofins: 0 }] }, ADMIN);
    const changes = diffDb(before, after);
    expect(changes.auditNotes).toHaveLength(1);
    expect(changes.audit).toEqual([]);
  });
});
