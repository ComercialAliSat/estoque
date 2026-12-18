import { describe, expect, it } from "vitest";
import { balance } from "./core";
import { closeConference, createInbound, reverseInbound, scanSerial } from "./inbound";
import { createSeedDb } from "../data/seed";

describe("entrada com item sem número de série", () => {
  const setup = () => {
    const db = createSeedDb();
    const admin = db.profiles.find((p) => p.role === "admin")!.id;
    const company = db.companies[0].id;
    const dest = db.locations.find((l) => l.companyId === company && l.type === "deposito")!.id;
    const product = db.products[0];
    product.requiresSerial = false;
    const before = balance(db, company, product.id, dest);
    const inb = createInbound(db, { companyId: company, supplierId: db.suppliers[0].id, nfeKey: "1".repeat(44), destLocationId: dest, freight: 30, items: [{ productId: product.id, qty: 10, unitPrice: 10 }] }, admin);
    return { db, admin, company, dest, product, before, inb };
  };

  it("entra pela quantidade, sem leitura, e o estorno desfaz", () => {
    const { db, admin, company, dest, product, before, inb } = setup();
    expect(() => scanSerial(db, inb.id, "X1", inb.items[0].id, admin)).toThrow(/não usa número de série/);
    expect(closeConference(db, inb.id, admin)).toHaveLength(0);
    expect(balance(db, company, product.id, dest)).toBe(before + 10);
    expect(db.inbounds.find((i) => i.id === inb.id)!.items[0].receivedQty).toBe(10);
    reverseInbound(db, inb.id, admin, "teste");
    expect(balance(db, company, product.id, dest)).toBe(before);
  });

  it("falta aprovada reduz a quantidade que entra", () => {
    const { db, admin, company, dest, product, before, inb } = setup();
    inb.divergences.push({ id: "d1", kind: "falta", itemId: inb.items[0].id, qty: 3, reason: "faltou", status: "aprovada", requestedBy: "x" });
    closeConference(db, inb.id, admin);
    expect(balance(db, company, product.id, dest)).toBe(before + 7);
  });
});
