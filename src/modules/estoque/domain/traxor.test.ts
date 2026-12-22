import { describe, expect, it } from "vitest";
import { isResaleOnly, saleTax } from "./saleTax";
import type { Product } from "./types";

const asset = { recordType: "C", fiscal: {} } as unknown as Product;

describe("TRAXOR: tudo para venda", () => {
  it("produto imobilizado vira revenda na Traxor e continua imobilizado na Ali Sat", () => {
    expect(isResaleOnly({ name: "TRAXOR LTDA" })).toBe(true);
    expect(isResaleOnly({ name: "ALI SAT RASTREAMENTO" })).toBe(false);
    expect(saleTax(asset, "RS", 100).cst).toBe("41");
    const t = saleTax(asset, "RS", 100, true);
    expect(t.cst).toBe("51");
    expect(t.cfop).toBe("5102");
    expect(t.cbenef).toBe("RS052158");
  });
});
