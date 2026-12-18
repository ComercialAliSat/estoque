import { describe, expect, it } from "vitest";
import { findSerial, serialKeyFor, serialMatches } from "./core";
import { postAuditNote } from "./adjustments";
import { createSeedDb } from "../data/seed";

describe("número de série repetido em produtos diferentes", () => {
  const db = createSeedDb();
  const company = db.companies[0].id;
  const location = db.locations.find((l) => l.companyId === company && l.type === "deposito")!.id;
  const [a, b] = db.products.filter((p) => p.requiresSerial);
  const enter = (productId: string, serial: string, key: string) =>
    postAuditNote(db, {
      companyId: company, direction: "entrada", reason: "saldo_inicial", justification: "teste", locationId: location, idempotencyKey: key,
      items: [{ productId, serials: [serialKeyFor(db, serial, productId)], qty: 1, unitCost: 10, cfop: "", cst: "", icms: 0, ipi: 0, pis: 0, cofins: 0 }],
    }, db.profiles.find((u) => u.role === "admin")!.id);

  it("aceita o mesmo número em outro produto e mantém os dois separados", () => {
    enter(a.id, "REP1", "k1");
    enter(b.id, "rep1", "k2");
    const found = serialMatches(db, "REP1");
    expect(found.map((s) => s.productId)).toEqual([a.id, b.id]);
    expect(found[0].serial).toBe("REP1");
    expect(found[1].serial).toBe(`REP1~${b.code.toUpperCase().replace(/\s+/g, "")}`);
    expect(findSerial(db, `REP1~${a.code}`)?.productId).toBe(a.id);
  });

  it("continua recusando o número repetido no mesmo produto", () => {
    expect(() => enter(a.id, "REP1", "k3")).toThrow(/já está no estoque/);
    expect(() => enter(b.id, "REP1", "k4")).toThrow(/já está no estoque/);
  });
});
