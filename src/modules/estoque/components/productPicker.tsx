// Escolha de produto: lista para rolar, mais um campo para escrever o código ou o nome.
import { useCallback, useId, useState } from "react";
import type { Product } from "../domain/types";
import { Input, Select } from "./ui";

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const label = (p: Product) => `${p.code} · ${p.name}`;

/** Cada palavra digitada precisa aparecer no código ou no nome, em qualquer ordem e sem ligar para acento. */
export function matchProducts(options: Product[], query: string): Product[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return options.filter((p) => words.every((w) => plain(label(p)).includes(w)));
}

/** Um campo só: clicar abre a lista inteira para rolar; escrever filtra a mesma lista. */
export function ProductCombo({ options, value, onChange, ariaLabel, disabled }: { options: Product[]; value: string; onChange: (id: string) => void; ariaLabel: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const selected = options.find((p) => p.id === value);
  const found = matchProducts(options, query);

  // Ao abrir, a lista vem inteira, já parada no produto escolhido.
  const show = () => {
    if (open || disabled) return;
    setQuery("");
    setActive(Math.max(0, options.findIndex((p) => p.id === value)));
    setOpen(true);
  };
  const pick = (p: Product) => { onChange(p.id); setOpen(false); };
  const scrollToActive = useCallback((el: HTMLLIElement | null) => el?.scrollIntoView({ block: "nearest" }), []);

  return (
    <div className="relative">
      <Input role="combobox" aria-label={ariaLabel} aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off" disabled={disabled}
        aria-activedescendant={open && found[active] ? `${listId}-${found[active].id}` : undefined}
        placeholder="Escreva ou escolha na lista" className="w-full pr-8" value={open ? query : selected ? label(selected) : ""}
        onClick={show}
        onBlur={() => setOpen(false)}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return show();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => Math.min(Math.max(i + step, 0), Math.max(found.length - 1, 0)));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (open && found[active]) pick(found[active]);
          } else if (e.key === "Escape" || e.key === "Tab") setOpen(false);
        }} />
      <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">▼</span>
      {open && (
        <ul id={listId} role="listbox" aria-label={ariaLabel} onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.preventDefault()}
          className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto rounded-md border border-slate-300 bg-white py-1 font-normal shadow-lg">
          {found.length === 0 && <li className="px-3 py-2 text-slate-500">Nenhum produto encontrado</li>}
          {found.map((p, i) => (
            <li key={p.id} id={`${listId}-${p.id}`} role="option" aria-selected={p.id === value} ref={i === active ? scrollToActive : undefined}
              onMouseMove={() => setActive(i)} onClick={() => pick(p)}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-sky-100" : p.id === value ? "bg-slate-100" : ""}`}>{label(p)}</li>
          ))}
        </ul>
      )}
    </div>
  );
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
