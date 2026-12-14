import { DomainError, audit, nextId, round2 } from "./core";
import type { AssetTaxRow, Db, DifalRule, Id } from "./types";

export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];

/** Registro vigente da UF: a maior vigência já iniciada; no empate, o criado por último. */
export function currentDifal(db: Db, uf: string | undefined, on = today()): DifalRule | undefined {
  let best: DifalRule | undefined;
  for (const r of db.difalRules) if (r.uf === uf && r.validFrom <= on && (!best || r.validFrom >= best.validFrom)) best = r;
  return best;
}

export const difalValue = (base: number, r: DifalRule) => round2((base * (r.rate + r.fcp)) / 100);

export const assetRow = (db: Db, uf: string | undefined) => db.assetTaxRows.find((r) => r.uf === uf);

export function addDifalRule(db: Db, input: Omit<DifalRule, "id">, by: Id) {
  if (!UFS.includes(input.uf)) throw new DomainError("validacao", "Escolha a UF de destino.");
  if (!input.band.trim()) throw new DomainError("validacao", "Informe a faixa.");
  if (![input.rate, input.fcp].every((n) => n >= 0 && n <= 100)) throw new DomainError("validacao", "Percentual e FCP devem ficar entre 0 e 100.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.validFrom)) throw new DomainError("validacao", "Informe a data de vigência.");
  const rule = { ...input, id: nextId(db, "difal") };
  db.difalRules.push(rule);
  audit(db, by, "difal.novo_registro", rule.id, undefined, `${rule.uf} ${rule.rate}% FCP ${rule.fcp}% desde ${rule.validFrom}`);
}

export function saveAssetRow(db: Db, row: AssetTaxRow, by: Id) {
  if (![row.icms, row.reduction].every((n) => n >= 0 && n <= 100)) throw new DomainError("validacao", "Percentuais devem ficar entre 0 e 100.");
  if (!/^\d{4}$/.test(row.cfop)) throw new DomainError("validacao", "CFOP deve ter 4 dígitos.");
  const cur = db.assetTaxRows.find((r) => r.id === row.id);
  if (!cur) throw new DomainError("validacao", "Linha não encontrada.");
  Object.assign(cur, row);
  audit(db, by, "ativo_imobilizado.alterado", row.id, undefined, `${row.uf}: ICMS ${row.icms}%, CFOP ${row.cfop}`);
}

// Tabelas enviadas pelo cliente em 14/12/2026: carga inicial, editável depois nas telas C17 e C18.
const DIFAL_BANDS: [string, number, string][] = [
  ["Padrão", 10, "AC AL AM BA CE DF GO PA PB PE PR RJ RN RO RR SE TO"],
  ["Vizinhos", 7.5, "AP ES MG MS MT SC SP"],
  ["NE Pesado", 14.5, "MA PI"],
  ["Interna", 0, "RS"],
];

export function loadDifalTable(db: Db, by: Id) {
  if (db.difalRules.length) throw new DomainError("validacao", "A política DIFAL já tem registros.");
  for (const uf of UFS) {
    const [band, rate] = DIFAL_BANDS.find(([, , list]) => list.split(" ").includes(uf))!;
    db.difalRules.push({ id: nextId(db, "difal"), uf, band, rate, fcp: 0, validFrom: "2026-05-13" });
  }
  audit(db, by, "difal.carga_inicial", "difal", undefined, `${UFS.length} UFs`);
}

export function loadAssetTable(db: Db, by: Id) {
  if (db.assetTaxRows.length) throw new DomainError("validacao", "A tabela do ativo imobilizado já tem registros.");
  for (const uf of [...UFS, "EX"]) {
    const cfop = uf === "RS" ? "5551" : uf === "EX" ? "7551" : "6551";
    db.assetTaxRows.push({ id: nextId(db, "ativo"), uf, icms: 0, reduction: 0, cst: "51 - Diferimento", cfop });
  }
  audit(db, by, "ativo_imobilizado.carga_inicial", "convenio_padrao", undefined, `${UFS.length + 1} linhas`);
}
