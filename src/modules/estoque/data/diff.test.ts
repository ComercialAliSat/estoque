import { describe, expect, it } from "vitest";
import { postAuditNote } from "../domain/adjustments";
import { closeConference, createInbound, scanSerial, startConference } from "../domain/inbound";
import { diffDb, hasServerChanges } from "./diff";
import { ADMIN, createSeedDb, nfeKey, TRAXOR } from "./seed";

describe("o que vai para o banco", () => {
  it("cadastro novo é gravado e cadastro não se apaga", () => {
    const before = createSeedDb();
    const after = structuredClone(before);
    after.products.push({ ...after.products[0], id: "novo", code: "NOVO" });
    const c = diffDb(before, after);
    expect(c.products.map((p) => p.id)).toEqual(["novo"]);
    expect(hasServerChanges(c.server)).toBe(false);
    const gone = structuredClone(before);
    gone.products.pop();
    expect(() => diffDb(before, gone)).toThrow(/não pode ser apagado/);
  });

  it("uma entrada conferida leva documentos, séries, movimentos e histórico juntos", () => {
    const before = createSeedDb();
    const after = structuredClone(before);
    const inb = createInbound(after, { companyId: TRAXOR, supplierId: "f_br", nfeKey: nfeKey(777), destLocationId: "l_dep_t", items: [{ productId: "p_cam", qty: 1, unitPrice: 10 }] }, ADMIN);
    startConference(after, inb.id, ADMIN);
    scanSerial(after, inb.id, "DIF1", inb.items[0].id, ADMIN);
    closeConference(after, inb.id, ADMIN);
    const { server, audit } = diffDb(before, after);
    expect(server.docs.map((d) => d.collection)).toContain("inbounds");
    expect(server.serials.map((s) => [s.serial, s.prev])).toEqual([["DIF1", null]]);
    expect(server.movements).toHaveLength(1);
    expect(audit.length).toBeGreaterThan(0);
  });

  it("série alterada leva o estado anterior; rascunho descartado é apagado", () => {
    const before = createSeedDb();
    const after = structuredClone(before);
    after.serials[0].commercial = "perdido";
    after.imports = after.imports.filter((i) => i.id !== "imp_2");
    const { server } = diffDb(before, after);
    expect(server.serials[0].prev).toEqual({ locationId: before.serials[0].locationId, commercial: before.serials[0].commercial });
    expect(server.deletes).toEqual([{ collection: "imports", id: "imp_2" }]);
  });

  it("não altera movimentos nem cria login pela tela", () => {
    const before = createSeedDb();
    const moved = structuredClone(before);
    moved.movements.shift();
    expect(() => diffDb(before, moved)).toThrow(/não podem ser alteradas/);
    const user = structuredClone(before);
    user.profiles.push({ ...user.profiles[0], id: "u_novo" });
    expect(() => diffDb(before, user)).toThrow(/painel do Supabase/);
  });

  it("com nota de auditoria, séries e movimentos ficam por conta da função da nota", () => {
    const before = createSeedDb();
    const after = structuredClone(before);
    postAuditNote(after, { companyId: TRAXOR, direction: "entrada", reason: "saldo_inicial", justification: "x", locationId: "l_dep_t", idempotencyKey: "k", items: [{ productId: "p_cam", serials: ["DIF2"], qty: 1, unitCost: 1, cfop: "", cst: "", icms: 0, ipi: 0, pis: 0, cofins: 0 }] }, ADMIN);
    const c = diffDb(before, after);
    expect(c.auditNotes).toHaveLength(1);
    expect(hasServerChanges(c.server)).toBe(false);
    expect(c.audit).toEqual([]);
  });
});
