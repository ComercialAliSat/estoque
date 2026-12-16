import { describe, expect, it } from "vitest";
import { matchProducts } from "../components/productPicker";
import { emptyProduct } from "./products";

describe("busca de produto", () => {
  it("acha por código ou palavras do nome, sem ligar para acento e ordem", () => {
    const list = [{ ...emptyProduct(), id: "1", code: "MC804A", name: "Câmera traseira AHD" }, { ...emptyProduct(), id: "2", code: "MC904", name: "MDVR 4 canais" }];
    expect(matchProducts(list, "camera ahd").map((p) => p.id)).toEqual(["1"]);
    expect(matchProducts(list, "904").map((p) => p.id)).toEqual(["2"]);
    expect(matchProducts(list, "")).toHaveLength(2);
    expect(matchProducts(list, "xyz")).toHaveLength(0);
  });
});
