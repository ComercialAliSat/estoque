// Kit que já veio montado: lê a série de quem tem e lança os demais só pela quantidade.
import { useState } from "react";
import { Badge, Btn, Field, Input, useToast } from "../components/ui";
import { entryProblem } from "../domain/adjustments";
import { serialKeyFor } from "../domain/core";
import { kitEntryItems } from "../domain/kits";
import { parseSerialList } from "../domain/mothercode";
import type { AuditNoteItem, Product } from "../domain/types";
import { useCtx } from "../session";

interface Props {
  kit: Product;
  companyId: string;
  used: Set<string>;
  tax: Parameters<typeof kitEntryItems>[1]["tax"];
  onAdd: (items: AuditNoteItem[]) => void;
}

export function KitEntry({ kit, companyId, used, tax, onAdd }: Props) {
  const ctx = useCtx();
  const toast = useToast();
  const [kits, setKits] = useState("1");
  const [serials, setSerials] = useState<Record<string, string[]>>({});
  const [costs, setCosts] = useState<Record<string, string>>({});
  const [codes, setCodes] = useState<Record<string, string>>({});
  const n = Number(kits) || 0;

  const read = (productId: string) => {
    const accepted = [...(serials[productId] ?? [])];
    const refused: string[] = [];
    for (const raw of parseSerialList(codes[productId] ?? "").unique) {
      const key = serialKeyFor(ctx.db, raw, productId);
      const problem = accepted.includes(key) || used.has(key) ? "já foi lida" : entryProblem(ctx.db, key, companyId, productId);
      if (problem) refused.push(`${key} ${problem}`);
      else accepted.push(key);
    }
    if (refused.length) toast.err(`Recusadas: ${refused.slice(0, 5).join("; ")}.`);
    setSerials({ ...serials, [productId]: accepted });
    setCodes({ ...codes, [productId]: "" });
  };
  const add = () => {
    try {
      const values = Object.fromEntries(Object.entries(costs).map(([id, v]) => [id, v === "" ? undefined : Number(v)]));
      onAdd(kitEntryItems(ctx.db, { kitProductId: kit.id, kits: n, serials, costs: values, tax }));
    } catch (e) {
      toast.err((e as Error).message);
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3">
      <p className="mb-2 text-sm">Kit pronto: entra no estoque cada componente, e o kit passa a aparecer como montado.</p>
      <Field label="Quantos kits" className="max-w-32"><Input type="number" min={1} value={kits} onChange={(e) => setKits(e.target.value)} /></Field>
      {kit.kitComponents.map((c) => {
        const part = ctx.db.products.find((x) => x.id === c.productId);
        const list = serials[c.productId] ?? [];
        return (
          <div key={c.productId} className="mt-3 rounded-md border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <p className="text-sm font-medium">{part?.code} · {part?.name} <span className="font-normal text-slate-500">— {c.qty * n} un. {part?.requiresSerial ? `(${list.length} série(s) lida(s))` : "(sem série)"}</span></p>
              <Field label="Valor unitário (R$)" className="w-40"><Input type="number" min={0} step="0.01" value={costs[c.productId] ?? ""} onChange={(e) => setCosts({ ...costs, [c.productId]: e.target.value })} /></Field>
            </div>
            {part?.requiresSerial && (
              <>
                <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); read(c.productId); }}>
                  <Input className="max-w-md font-mono" aria-label={`Série de ${part.name}`} placeholder="Bipe a série" value={codes[c.productId] ?? ""} onChange={(e) => setCodes({ ...codes, [c.productId]: e.target.value })} />
                  <Btn type="submit" variant="secondary">Ler</Btn>
                </form>
                <div className="mt-1 flex flex-wrap gap-2">{list.map((s) => <Badge key={s} tone="blue">{s} <button aria-label={`Remover ${s}`} onClick={() => setSerials({ ...serials, [c.productId]: list.filter((x) => x !== s) })}>✕</button></Badge>)}</div>
              </>
            )}
          </div>
        );
      })}
      <div className="mt-3"><Btn onClick={add}>Adicionar kit à nota</Btn></div>
    </div>
  );
}
