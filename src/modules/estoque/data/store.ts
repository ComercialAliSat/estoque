// Adaptador de dados "demo": o banco fica em memória e é persistido no localStorage.
// Todas as regras vêm de domain/ (funções puras e testadas). Para produção, o mesmo contrato
// é implementado sobre o Supabase (ver supabase/migrations) — decisão registrada em docs/decisions.md.
import { useSyncExternalStore } from "react";
import { DomainError, atomic } from "../domain/core";
import { byCode } from "../domain/products";
import type { Db } from "../domain/types";
import { REMOTE } from "./mode";
import { loadRemote, pushRemote } from "./remote";
import { DEMO_LISTS, createSeedDb, emptyDb } from "./seed";

const KEY = "estoque.demo.db.v1";
let db: Db = sortProducts(REMOTE ? emptyDb() : load());
let saving = false;
let version = 0;
const listeners = new Set<() => void>();

// Todas as telas e listas mostram os produtos na sequência do código.
function sortProducts(d: Db): Db {
  d.products.sort(byCode);
  return d;
}

function load(): Db {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    // campos novos: dados salvos antes deles continuam valendo.
    if (raw) return { auditNotes: [], difalRules: [], assetTaxRows: [], productExtras: [], lists: structuredClone(DEMO_LISTS), ...(JSON.parse(raw) as Partial<Db>) } as Db;
  } catch {
    /* ignora: cai no seed */
  }
  return createSeedDb();
}

function persist() {
  if (REMOTE) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* sem armazenamento: segue em memória */
  }
}

function emit() {
  version += 1;
  sortProducts(db);
  persist();
  listeners.forEach((l) => l());
}

export function getDb(): Db {
  return db;
}

export type Result<T> = { ok: true; value: T; pending?: Promise<void> } | { ok: false; error: string };

/** Banco real: recarrega tudo do servidor (depois de entrar e depois de cada gravação). */
export async function hydrate(): Promise<void> {
  db = await loadRemote();
  emit();
}
export function clearDb() {
  db = emptyDb();
  emit();
}

// Grava no Supabase e só então atualiza a tela, com o que o servidor devolveu.
async function commit(draft: Db): Promise<void> {
  saving = true;
  try {
    await pushRemote(db, draft);
  } finally {
    saving = false;
    await hydrate();
  }
}

/** Executa uma operação de domínio de forma atômica; em erro, nada muda e a mensagem vem em português. */
export function mutate<T>(fn: (db: Db) => T): Result<T> {
  try {
    if (REMOTE) {
      if (saving) return { ok: false, error: "Aguarde a gravação anterior terminar." };
      // As regras rodam numa cópia; a tela só muda quando o servidor confirmar.
      const draft = structuredClone(db);
      draft.idempotency = {};
      const value = fn(draft);
      return { ok: true, value, pending: commit(draft) };
    }
    const value = atomic(db, () => fn(db));
    emit();
    return { ok: true, value };
  } catch (e) {
    // Erros de validação (DomainError ou Error simples lançado numa tela) viram mensagem para a pessoa.
    // Erros de programação (TypeError etc.) ficam no console e a pessoa vê uma mensagem genérica.
    const isBug = e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError || e instanceof SyntaxError;
    if (e instanceof DomainError || (e instanceof Error && !isBug)) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Algo deu errado. Tente de novo; se continuar, avise o administrador." };
  }
}

export function resetDemo() {
  db = createSeedDb();
  emit();
}

export function useDb(): Db {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => version,
  );
  return db;
}

/** Porta de acesso ao banco para as integrações (leitura direta; escrita atômica e persistida). */
export const dbIO = {
  read: () => db,
  write: <T,>(fn: (d: Db) => T): T => {
    const r = mutate(fn);
    if (!r.ok) throw new Error(r.error);
    // Se o banco recusar depois, a pessoa precisa saber.
    r.pending?.catch((e: Error) => window.alert(e.message));
    return r.value;
  },
};
