import { describe, expect, it } from "vitest";
import { ADMIN, ADMIN2, OPER, TRAXOR, createSeedDb, nfeKey } from "../data/seed";
import { closeConference, scanSerial } from "./inbound";
import { importProblems, landedCost, newImport, paidRate, postImport } from "./importacao";
import { nfeNumber } from "./nfe";
import { CATALOG, compatibleCameras, compatibleHosts, loadCatalog } from "./catalogo";
import { duplicateProduct, emptyProduct, productQty, saveListItem, saveProductExtra } from "./products";
import { saveOrder } from "./purchasing";
import { deleteUser, setUserActive } from "./users";
import type { ImportProcess } from "./types";

const draft = (): ImportProcess => ({
  ...newImport(TRAXOR), invoiceNo: "INV-T", supplierId: "f_cn", destLocationId: "l_dep_t", fxDi: 5.2,
  swifts: [{ amount: 100, rate: 5 }, { amount: 300, rate: 6 }],
  invoices: [
    { id: "n1", kind: "venda", number: "10", nfeKey: nfeKey(901), items: [{ productId: "p_cam", qty: 2, unitValue: 10, weight: 1 }] },
    { id: "n2", kind: "comodato", number: "11", nfeKey: nfeKey(902), items: [{ productId: "p_trk", qty: 1, unitValue: 20, weight: 3 }] },
  ],
  costLines: [
    { id: "c1", description: "Desembaraço", value: 100, currency: "BRL", noteId: "", splitBy: "valor" },
    { id: "c2", description: "Frete", value: 10, currency: "USD", noteId: "n2", splitBy: "peso" },
  ],
});

describe("importação", () => {
  it("usa a média ponderada dos SWIFTs e divide os custos entre as notas", () => {
    const imp = draft();
    expect(paidRate(imp)).toBe(5.75);
    const r = landedCost(imp);
    expect(r.lines.map((l) => l.unit)).toEqual([82.5, 222.5]); // 115 + 50 (2 un.) e 115 + 50 + 57,50
    expect(r.total).toBe(387.5);
  });

  it("lança uma entrada por nota e a série recebe o custo real como definitivo", () => {
    const db = createSeedDb();
    const before = db.inbounds.length;
    const imp = postImport(db, draft(), ADMIN);
    expect(db.inbounds.length).toBe(before + 2);
    const inb = db.inbounds.find((i) => i.importId === imp.id && i.items[0].productId === "p_cam")!;
    expect(inb.status).toBe("em_conferencia");
    scanSerial(db, inb.id, "IMPCAM1", inb.items[0].id, ADMIN);
    scanSerial(db, inb.id, "IMPCAM2", inb.items[0].id, ADMIN);
    const serials = closeConference(db, inb.id, ADMIN);
    expect(serials.map((s) => [s.cost, s.costStatus])).toEqual([[82.5, "definitivo"], [82.5, "definitivo"]]);
    expect(() => postImport(db, imp, ADMIN)).toThrow(/já lançada/);
  });

  it("não lança nada com pendência e não repete chave de nota", () => {
    const db = createSeedDb();
    const bad = draft();
    bad.invoices![1].nfeKey = bad.invoices![0].nfeKey;
    expect(importProblems(db, bad).join()).toMatch(/chave já lançada/);
    const n = db.inbounds.length;
    expect(() => postImport(db, bad, ADMIN)).toThrow();
    expect(db.inbounds.length).toBe(n);
    expect(db.imports.some((i) => i.invoiceNo === "INV-T")).toBe(false);
  });

  it("lê o número da nota dentro da chave", () => {
    expect(nfeNumber("43261229989683000133550010000012341000000015")).toBe("1234");
    expect(nfeNumber("123")).toBe("");
  });
});

describe("cadastro, pedido e usuários", () => {
  it("mostra a quantidade do produto e não repete nome de grupo", () => {
    const db = createSeedDb();
    expect(productQty(db, "p_cabo", [TRAXOR])).toBeGreaterThan(0);
    expect(() => saveListItem(db, { kind: "grupo", name: "câmeras" }, ADMIN)).toThrow();
  });

  it("enviar pedido com responsável cria uma demanda só, na fila do Argos", () => {
    const db = createSeedDb();
    const o = saveOrder(db, { companyId: TRAXOR, supplierId: "f_br", currency: "BRL", items: [{ productId: "p_cam", qty: 1, unitPrice: 1 }], responsibleId: ADMIN2 }, true, ADMIN);
    const demands = db.events.filter((e) => e.type === "demanda.pedido_compra");
    expect(demands).toHaveLength(1);
    expect(demands[0].payload).toMatchObject({ orderId: o.id, responsibleId: ADMIN2, email: "admin2@demo.local" });
  });

  it("exclui só usuário sem histórico e protege o próprio administrador", () => {
    const db = createSeedDb();
    expect(() => setUserActive(db, ADMIN, false, ADMIN)).toThrow(/próprio/);
    expect(() => deleteUser(db, ADMIN2, ADMIN)).toThrow(/Desative/);
    deleteUser(db, OPER, ADMIN);
    expect(db.profiles.some((u) => u.id === OPER)).toBe(false);
    expect(() => setUserActive(db, ADMIN, false, OPER)).toThrow();
  });
});

describe("duplicar produto", () => {
  it("copia os dados, deixa o código em branco e não mexe no original", () => {
    const src = { ...emptyProduct(), id: "a", code: "X1", name: "Câmera", active: false, version: 3, fiscal: { difal: 1 } };
    const copy = duplicateProduct(src);
    expect([copy.id, copy.code, copy.name, copy.active, copy.version]).toEqual(["", "", "Câmera (cópia)", true, 1]);
    copy.fiscal!.difal = 2;
    expect(src.fiscal.difal).toBe(1);
  });
});

describe("características do produto", () => {
  it("guarda, limpa linhas vazias e apaga quando fica sem nada", () => {
    const db = createSeedDb();
    saveProductExtra(db, "p1", " Gravador 4G ", [{ name: "Canais", value: "4" }, { name: "", value: "x" }, { name: "IA", value: " " }]);
    expect(db.productExtras).toEqual([{ id: "p1", description: "Gravador 4G", specs: [{ name: "Canais", value: "4" }] }]);
    saveProductExtra(db, "p1", "", []);
    expect(db.productExtras).toHaveLength(0);
  });
});

describe("catálogo de câmeras", () => {
  it("cria os que faltam, não mexe em produto existente e cruza compatibilidade", () => {
    const db = createSeedDb();
    const p0 = db.products[0];
    p0.name = "Dashcam MC403 (minha)"; p0.image = "x"; p0.salePrice = 99;
    saveProductExtra(db, p0.id, "meu texto", [{ name: "Canais", value: "meu" }]);
    const r = loadCatalog(db, "u1", true);
    expect(r.created).toBe(CATALOG.length - 1);
    expect(r.updated).toBe(1);
    const ex = db.productExtras.find((x) => x.id === p0.id)!;
    expect(ex.description).toBe("meu texto");
    expect(ex.specs.find((s) => s.name === "Canais")!.value).toBe("meu");
    expect(ex.slotType).toBe("ahd");
    expect(p0.image).toBe("x");
    expect(p0.salePrice).toBe(99);
    const names = (l: { code: string }[]) => l.map((x) => x.code);
    expect(names(compatibleCameras(db, p0.id))).not.toContain("MC807I");
    expect(names(compatibleCameras(db, p0.id))).toContain("MC804A");
    const mc904 = db.products.find((x) => x.code === "MC904")!;
    expect(names(compatibleCameras(db, mc904.id))).toContain("MC807I");
    const mc202 = db.products.find((x) => x.code === "MC202E")!;
    expect(compatibleCameras(db, mc202.id)).toHaveLength(0);
    const cam807i = db.products.find((x) => x.code === "MC807I")!;
    expect(names(compatibleHosts(db, cam807i.id)).sort()).toEqual(["MC904", "MC908"]);
    expect(() => loadCatalog(createSeedDb(), "u1", false)).toThrow();
  });
});
