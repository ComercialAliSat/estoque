import { describe, expect, it } from "vitest";
import { createSeedDb } from "../data/seed";
import { createInbound, freightShare } from "./inbound";
import { kitAvailable, kitEntryItems } from "./kits";
import { postAuditNote } from "./adjustments";

describe("frete da entrada", () => {
  it("divide pelo valor dos itens", () => {
    const db = createSeedDb();
    const company = db.companies[0].id;
    const location = db.locations.find((l) => l.companyId === company && l.type === "deposito")!.id;
    const inb = createInbound(db, {
      companyId: company, supplierId: db.suppliers[0].id, nfeKey: "1".repeat(44), destLocationId: location, freight: 100,
      items: [{ productId: "p_cam", qty: 1, unitPrice: 300 }, { productId: "p_sen", qty: 2, unitPrice: 50 }],
    }, db.profiles.find((p) => p.role === "admin")!.id);
    expect(inb.items.map((i) => freightShare(inb, i.id))).toEqual([75, 25]);
  });
});

describe("entrada de kit pronto", () => {
  const db = createSeedDb();
  const kit = db.products.find((p) => p.klass === "kit")!;
  const tax = { cfop: "", cst: "", icms: 0, ipi: 0, pis: 0, cofins: 0 };
  const serialized = kit.kitComponents.filter((c) => db.products.find((p) => p.id === c.productId)!.requiresSerial);
  const serials = Object.fromEntries(serialized.map((c) => [c.productId, Array.from({ length: c.qty * 2 }, (_, i) => `${c.productId}-${i}`)]));
  const costs = Object.fromEntries(kit.kitComponents.map((c) => [c.productId, 10]));

  it("gera uma linha por componente, com série só em quem tem", () => {
    const items = kitEntryItems(db, { kitProductId: kit.id, kits: 2, serials, costs, tax });
    expect(items.map((i) => [i.productId, i.qty])).toEqual(kit.kitComponents.map((c) => [c.productId, c.qty * 2]));
    for (const i of items) expect(i.serials.length).toBe(serials[i.productId]?.length ?? 0);
  });

  it("recusa quando falta série", () => {
    expect(() => kitEntryItems(db, { kitProductId: kit.id, kits: 3, serials, costs, tax })).toThrow(/leia/);
  });
});

describe("kit com um item sem número de série", () => {
  it("lança o item sem série só pela quantidade e o kit fica disponível", () => {
    const db = createSeedDb();
    const company = db.companies[0].id;
    const location = db.locations.find((l) => l.companyId === company && l.type === "deposito")!.id;
    const admin = db.profiles.find((p) => p.role === "admin")!.id;
    const kit = db.products.find((p) => p.klass === "kit")!;
    const [first, second] = kit.kitComponents;
    db.products.find((p) => p.id === second.productId)!.requiresSerial = false;
    const before = kitAvailable(db, company, kit.id);
    const items = kitEntryItems(db, {
      kitProductId: kit.id, kits: 1, serials: { [first.productId]: Array.from({ length: first.qty }, (_, i) => `MIX${i}`) },
      costs: { [first.productId]: 10, [second.productId]: 5 }, tax: { cfop: "", cst: "", icms: 0, ipi: 0, pis: 0, cofins: 0 },
    });
    expect(items[1]).toMatchObject({ serials: [], qty: second.qty });
    postAuditNote(db, { companyId: company, direction: "entrada", reason: "saldo_inicial", justification: "kit pronto", locationId: location, items, idempotencyKey: "mix" }, admin);
    expect(kitAvailable(db, company, kit.id)).toBeGreaterThanOrEqual(before);
  });
});
