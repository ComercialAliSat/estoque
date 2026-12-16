// Escolha de produto: lista para rolar, mais um campo para escrever o código ou o nome.
import { useState } from "react";
import type { Product } from "../domain/types";
import { Input, Select } from "./ui";

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const label = (p: Product) => `${p.code} · ${p.name}`;

/** Cada palavra digitada precisa aparecer no código ou no nome, em qualquer ordem e sem ligar para acento. */
export function matchProducts(options: Product[], query: string): Product[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return options.filter((p) => words.every((w) => plain(label(p)).includes(w)));
}

/** Lista para rolar e escolher, mais um campo para escrever: ao digitar, a lista filtra e o primeiro resultado já fica escolhido. */
export function ProductPicker({ options, value, onChange, ariaLabel }: { options: Product[]; value: string; onChange: (id: string) => void; ariaLabel: string }) {
  const [query, setQuery] = useState("");
  const found = matchProducts(options, query);
  const selected = options.find((p) => p.id === value);
  const list = selected && !found.includes(selected) ? [selected, ...found] : found;
  return (
    <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[14rem_1fr]">
      <Input aria-label={`Procurar ${ariaLabel.toLowerCase()}`} autoComplete="off" placeholder="Escreva para procurar" value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          const first = e.target.value.trim() ? matchProducts(options, e.target.value)[0] : undefined;
          if (first) onChange(first.id);
        }}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      <Select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{query.trim() && found.length === 0 ? "Nenhum produto encontrado" : "Escolha o produto"}</option>
        {list.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
      </Select>
    </div>
  );
}
