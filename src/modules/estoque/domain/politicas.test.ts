import { describe, expect, it } from "vitest";
import { emptyDb } from "../data/seed";
import { addDifalRule, assetRow, currentDifal, difalValue, loadAssetTable, loadDifalTable } from "./politicas";

describe("políticas fiscais", () => {
  it("carrega a política DIFAL enviada, uma regra por UF", () => {
    const db = emptyDb();
    loadDifalTable(db, "u");
    expect(db.difalRules).toHaveLength(27);
    const rate = (uf: string) => currentDifal(db, uf, "2026-12-14")?.rate;
    expect([rate("AC"), rate("AP"), rate("PI"), rate("RS"), rate("PR"), rate("SC")]).toEqual([10, 7.5, 14.5, 0, 10, 7.5]);
    expect(() => loadDifalTable(db, "u")).toThrow();
  });

  it("alteração cria registro novo, vale a partir da data e preserva o anterior", () => {
    const db = emptyDb();
    loadDifalTable(db, "u");
    addDifalRule(db, { uf: "SP", band: "Vizinhos", rate: 8, fcp: 2, validFrom: "2027-01-01" }, "u");
    expect(currentDifal(db, "SP", "2026-12-31")?.rate).toBe(7.5);
    expect(difalValue(1000, currentDifal(db, "SP", "2027-01-01")!)).toBe(100);
    expect(db.difalRules.filter((r) => r.uf === "SP")).toHaveLength(2);
  });

  it("tabela do ativo imobilizado: CFOP dentro do estado, fora e exterior", () => {
    const db = emptyDb();
    loadAssetTable(db, "u");
    expect(db.assetTaxRows).toHaveLength(28);
    expect([assetRow(db, "RS")?.cfop, assetRow(db, "SP")?.cfop, assetRow(db, "EX")?.cfop]).toEqual(["5551", "6551", "7551"]);
  });
});
