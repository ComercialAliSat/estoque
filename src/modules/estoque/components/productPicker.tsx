// Campo de produto com busca: escreve parte do código ou do nome e escolhe na lista filtrada.
import { useState } from "react";
import type { Product } from "../domain/types";
import { Input } from "./ui";

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const label = (p: Product) => `${p.code} · ${p.name}`;

/** Cada palavra digitada precisa aparecer no código ou no nome, em qualquer ordem e sem ligar para acento. */
export function matchProducts(options: Product[], query: string): Product[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return options.filter((p) => words.every((w) => plain(label(p)).includes(w)));
}

export function ProductPicker({ options, value, onChange, ariaLabel }: { options: Product[]; value: string; onChange: (id: string) => void; ariaLabel: string }) {
  const [query, setQuery] = useState<string | null>(null); // null = fechado
  const selected = options.find((p) => p.id === value);
  const found = query === null ? [] : matchProducts(options, query);
  const pick = (id: string) => { onChange(id); setQuery(null); };
  return (
    <div className="relative min-w-0 flex-1">
      <Input aria-label={ariaLabel} role="combobox" aria-expanded={query !== null} autoComplete="off" placeholder="Digite o código ou o nome do produto"
        value={query ?? (selected ? label(selected) : "")}
        onFocus={() => setQuery("")} onBlur={() => setQuery(null)} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setQuery(null);
          if (e.key === "Enter") { e.preventDefault(); if (found[0]) pick(found[0].id); }
        }} />
      {query !== null && (
        <ul role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-300 bg-white text-sm shadow-lg">
          {found.map((p) => (
            <li key={p.id} role="option" aria-selected={p.id === value}>
              {/* onMouseDown: escolhe antes de o campo perder o foco */}
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-sky-50" onMouseDown={(e) => { e.preventDefault(); pick(p.id); }}>{label(p)}</button>
            </li>
          ))}
          {found.length === 0 && <li className="px-3 py-2 text-slate-500">Nenhum produto encontrado.</li>}
        </ul>
      )}
    </div>
  );
}
