import { describe, expect, it } from "vitest";
import { createSeedDb } from "../data/seed";
import { balance } from "./core";
import { customerFiscalComplete } from "./fiscal";
import { addKitToOutbound, kitAvailable, removeKitFromOutbound, saveKit, swapKitSerial } from "./kits";
import { productQty } from "./products";
import {
  addOutboundSerial, cancelOutboundAfterInvoiceCancel, createOutbound, eligibilityProblem, removeOutboundSerial, requestOutboundInvoice,
  reviewOutbound, transmitOutboundInvoice,
} from "./sales";

/** Um componente com série e outro sem (material), na primeira empresa que tiver os dois. */
function setup() {
  const db = createSeedDb();
  for (const c of db.companies) {
    const free = db.serials.find((s) => !eligibilityProblem(db, s, c.id));
    const dep = db.locations.find((l) => l.companyId === c.id && l.type === "deposito");
    const mat = dep && db.products.find((p) => !p.requiresSerial && p.klass !== "kit" && p.recordType !== "S" && balance(db, c.id, p.id, dep.id) >= 4);
    if (!free || !dep || !mat) continue;
    const kit = saveKit(db, { code: "KT-9", name: "Kit teste", salePrice: 100, components: [{ productId: free.productId, qty: 1 }, { productId: mat.id, qty: 2 }] }, "u1");
    const customer = db.customers.find((x) => x.companyIds.includes(c.id) && !customerFiscalComplete(x).length)!;
    return { db, company: c.id, serialProduct: free.productId, mat: mat.id, dep: dep.id, kit, customer };
  }
  throw new Error("semente sem componentes");
}

describe("kits", () => {
  it("exige dois produtos diferentes", () => {
    const { db, mat } = setup();
    expect(() => saveKit(db, { code: "X", name: "X", components: [{ productId: mat, qty: 2 }] }, "u1")).toThrow();
  });

  it("vender o kit baixa o estoque de todos os componentes, e o cancelamento devolve", () => {
    const { db, company, serialProduct, mat, dep, kit, customer } = setup();
    const before = { kits: kitAvailable(db, company, kit.id), mat: balance(db, company, mat, dep), ser: productQty(db, serialProduct, [company]) };
    expect(before.kits).toBeGreaterThan(0);
    const o = createOutbound(db, { companyId: company, kind: "venda", customerId: customer.id }, "u1");
    addKitToOutbound(db, o.id, kit.id, 1, 100);
    const total = Object.values(o.unitValue).reduce((a, v) => a + v, 0) + o.kits![0].materials.reduce((a, m) => a + m.value, 0);
    expect(total).toBeCloseTo(100, 2);
    expect(() => removeOutboundSerial(db, o.id, o.serials[0])).toThrow();
    // o estoque só baixa com a nota autorizada
    expect(balance(db, company, mat, dep)).toBe(before.mat);
    reviewOutbound(db, o.id);
    requestOutboundInvoice(db, o.id, "u1");
    transmitOutboundInvoice(db, o.id, "u1");
    expect(balance(db, company, mat, dep)).toBe(before.mat - 2);
    expect(productQty(db, serialProduct, [company])).toBe(before.ser - 1);
    cancelOutboundAfterInvoiceCancel(db, o.id, "u1");
    expect(balance(db, company, mat, dep)).toBe(before.mat);
    expect(productQty(db, serialProduct, [company])).toBe(before.ser);
  });

  it("recusa kit sem estoque sem deixar nada pela metade; troca série e remove", () => {
    const { db, company, serialProduct, kit, customer } = setup();
    const o = createOutbound(db, { companyId: company, kind: "venda", customerId: customer.id }, "u1");
    expect(() => addKitToOutbound(db, o.id, kit.id, 9999, 100)).toThrow(/insuficiente/);
    expect(db.outbounds.find((x) => x.id === o.id)!.serials).toHaveLength(0);
    addKitToOutbound(db, o.id, kit.id, 1, 100);
    const cur = () => db.outbounds.find((x) => x.id === o.id)!;
    const old = cur().serials[0];
    const other = db.serials.find((s) => s.productId === serialProduct && s.serial !== old && !eligibilityProblem(db, s, company));
    if (other) {
      swapKitSerial(db, o.id, old, other.serial);
      expect(cur().serials).toEqual([other.serial]);
    } else expect(() => addOutboundSerial(db, o.id, old)).toThrow();
    removeKitFromOutbound(db, o.id, 0);
    expect(cur().serials).toHaveLength(0);
    expect(cur().kits).toHaveLength(0);
  });
});
