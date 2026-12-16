import { describe, expect, it } from "vitest";
import { emptyProduct } from "./products";
import { exchangeTax, saleTax } from "./saleTax";

describe("ICMS na venda", () => {
  it("imobilizado: CST 41, 5551/6551 e tudo zerado", () => {
    const p = { ...emptyProduct(), recordType: "C" as const };
    expect(saleTax(p, "RS", 1000)).toMatchObject({ cst: "41", cfop: "5551", base: 0, rate: 0, icms: 0, cbenef: "RS051514" });
    expect(saleTax(emptyProduct(), "RS", 10).cbenef).toBe("RS052158");
    expect(saleTax(p, "SC", 1000).cfop).toBe("6551");
  });
  it("revenda: CST 51, 5102/6102, 17% com diferimento = 12% da base", () => {
    expect(saleTax(emptyProduct(), "RS", 1000)).toMatchObject({ cst: "51", cfop: "5102", base: 1000, rate: 17, deferral: 29.4118, icms: 120 });
    expect(saleTax(emptyProduct(), "SP", 333.33)).toMatchObject({ cfop: "6102", icms: 40 });
  });
  it("troca/substituição: 5949/6949, sem cBenef e ICMS zero", () => {
    const asset = { ...emptyProduct(), recordType: "C" as const };
    expect(exchangeTax(asset, "RS", 500)).toMatchObject({ cst: "41", cfop: "5949", rate: 0, icms: 0, cbenef: "" });
    expect(exchangeTax(emptyProduct(), "RS", 500)).toMatchObject({ cst: "00", cfop: "5949", rate: 17, deferral: 0, icms: 0 });
    expect(exchangeTax(emptyProduct(), "SP", 500)).toMatchObject({ cfop: "6949", rate: 12 });
    expect(exchangeTax(emptyProduct(), "BA", 500).rate).toBe(7);
    expect(exchangeTax({ ...emptyProduct(), fiscal: { origin: "1" } }, "SP", 500).rate).toBe(4);
  });
});
