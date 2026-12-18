// Campo de escolha com busca: clicar abre a lista inteira para rolar; escrever filtra a mesma lista.
import { useCallback, useId, useState } from "react";

export interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Cada palavra digitada precisa aparecer no texto, em qualquer ordem e sem ligar para acento. */
export function matches(text: string, query: string): boolean {
  const target = plain(text);
  return plain(query).split(/\s+/).filter(Boolean).every((w) => target.includes(w));
}

export function Combo({ options, value, onChange, ariaLabel, disabled, className = "", inputClassName = "" }: {
  options: Option[]; value: string; onChange: (value: string) => void; ariaLabel?: string; disabled?: boolean; className?: string; inputClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const selected = options.find((o) => o.value === value);
  // A opção vazia ("Escolha…", "Todos…") aparece apagada no campo, como convite.
  const hint = options.find((o) => o.value === "")?.label;
  const found = options.filter((o) => matches(o.label, query));

  // Ao abrir, a lista vem inteira, já parada na opção escolhida.
  const show = () => {
    if (open || disabled) return;
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (o: Option) => {
    if (o.disabled) return;
    setOpen(false);
    if (o.value !== value) onChange(o.value);
  };
  const scrollToActive = useCallback((el: HTMLLIElement | null) => el?.scrollIntoView({ block: "nearest" }), []);

  return (
    <div className={`relative ${/(^|\s)w-/.test(className) ? "" : "w-full"} ${className}`}>
      <input role="combobox" aria-label={ariaLabel} aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off" disabled={disabled}
        aria-activedescendant={open && found[active] ? `${listId}-${active}` : undefined}
        placeholder={open ? "Escreva para procurar" : hint ?? "Escreva ou escolha na lista"} className={`${inputClassName} w-full pr-8`}
        value={open ? query : value === "" ? "" : selected?.label ?? ""}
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
          className="absolute left-0 z-30 mt-1 max-h-72 w-max min-w-full max-w-[min(32rem,90vw)] overflow-auto rounded-md border border-slate-300 bg-white py-1 text-sm font-normal shadow-lg">
          {found.length === 0 && <li className="px-3 py-2 text-slate-500">Nada encontrado</li>}
          {found.map((o, i) => (
            <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={o.value === value} aria-disabled={o.disabled} ref={i === active ? scrollToActive : undefined}
              onMouseMove={() => setActive(i)} onClick={() => pick(o)}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-sky-100" : o.value === value ? "bg-slate-100" : ""} ${o.disabled ? "opacity-50" : ""}`}>{o.label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
