import { describe, expect, it } from "vitest";
import { transferNeedsInvoice } from "./logistics";
import type { Db } from "./types";

const db = (need: boolean) => ({ params: { transferSameCompanyNeedsInvoice: need } }) as unknown as Db;

describe("transferência: com ou sem nota", () => {
  it("entre empresas sempre tem nota", () => expect(transferNeedsInvoice(db(false), { kind: "entre_empresas", withInvoice: false })).toBe(true));
  it("escolha da transferência vale", () => {
    expect(transferNeedsInvoice(db(true), { kind: "entre_locais", withInvoice: false })).toBe(false);
    expect(transferNeedsInvoice(db(false), { kind: "tecnico_terceiro", withInvoice: true })).toBe(true);
  });
  it("sem escolha: padrão antigo", () => {
    expect(transferNeedsInvoice(db(true), { kind: "entre_locais" })).toBe(true);
    expect(transferNeedsInvoice(db(true), { kind: "tecnico_terceiro" })).toBe(false);
  });
});
