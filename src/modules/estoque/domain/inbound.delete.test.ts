import { describe, expect, it } from "vitest";
import { createSeedDb } from "../data/seed";
import { deleteInbound } from "./inbound";

describe("excluir entrada", () => {
  it("apaga a não finalizada sem mexer no estoque e recusa a fechada", () => {
    const db = createSeedDb();
    const open = db.inbounds.find((i) => i.status !== "fechada" && i.status !== "estornada")!;
    const closed = db.inbounds.find((i) => i.status === "fechada")!;
    const [movs, serials] = [db.movements.length, db.serials.length];
    deleteInbound(db, open.id, "u1");
    expect(db.inbounds.some((i) => i.id === open.id)).toBe(false);
    expect([db.movements.length, db.serials.length]).toEqual([movs, serials]);
    expect(() => deleteInbound(db, closed.id, "u1")).toThrow(/estorno/);
  });
});
