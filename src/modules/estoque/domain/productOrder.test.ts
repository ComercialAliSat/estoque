import { describe, expect, it } from "vitest";
import { byCode, emptyProduct } from "./products";

describe("ordem dos produtos", () => {
  it("segue o número do código, não a ordem das letras", () => {
    const list = ["P-100", "P-02", "P-10", "P-01", "P-99", "P-11"].map((code) => ({ ...emptyProduct(), code }));
    expect(list.sort(byCode).map((p) => p.code)).toEqual(["P-01", "P-02", "P-10", "P-11", "P-99", "P-100"]);
  });
});
