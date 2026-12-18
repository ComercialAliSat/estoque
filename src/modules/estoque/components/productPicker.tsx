// Escolha de produto, no mesmo campo de busca usado nas outras listas.
import type { Product } from "../domain/types";
import { Combo, matches } from "./combo";
import { inputCls } from "./ui";

const label = (p: Product) => `${p.code} · ${p.name}`;

/** Produtos cujo código ou nome casam com o que foi escrito. */
export const matchProducts = (options: Product[], query: string) => options.filter((p) => matches(label(p), query));

export function ProductCombo({ options, value, onChange, ariaLabel, disabled, className }: { options: Product[]; value: string; onChange: (id: string) => void; ariaLabel: string; disabled?: boolean; className?: string }) {
  return <Combo ariaLabel={ariaLabel} value={value} onChange={onChange} disabled={disabled} className={className} inputClassName={inputCls}
    options={options.map((p) => ({ value: p.id, label: label(p) }))} />;
}
