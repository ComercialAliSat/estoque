import { REMOTE } from "../../data/mode";
import { supabase } from "../../data/remote";
import { clearDb, getDb, hydrate } from "../../data/store";
import type { AuthPort } from "../ports";

export const DEMO_PASSWORD = "demo123";
export const DEMO_MFA = "000000";
const KEY = "estoque.demo.session.v1";

/**
 * Autenticação SIMULADA (modo demo). O Argos troca esta implementação por Supabase Auth (com TOTP real).
 * Senha e código fixos só existem no modo demo; nenhum segredo real está no repositório.
 */
export const demoAuth: AuthPort = {
  async signIn(email, password) {
    const p = getDb().profiles.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!p || password !== DEMO_PASSWORD) return { error: "E-mail ou senha incorretos" };
    if (!p.active) return { error: "Acesso desativado. Fale com o administrador." };
    return { userId: p.id, needsMfa: p.role === "admin" };
  },
  async verifyMfa(_userId, code) {
    return code === DEMO_MFA;
  },
  async signOut() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignora */
    }
  },
  currentUserId() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as { userId: string }).userId : null;
    } catch {
      return null;
    }
  },
  async listUsers() {
    return getDb().profiles.map((p) => ({ id: p.id, name: p.name, email: p.email }));
  },
};

/** Supabase Auth. Quem não tem perfil ativo no estoque não entra. A verificação em duas etapas ainda não está ligada. */
export const supabaseAuth: AuthPort = {
  ...demoAuth,
  async signIn(email, password) {
    const { data, error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { error: "E-mail ou senha incorretos" };
    try {
      await hydrate();
    } catch (e) {
      return { error: `Não foi possível carregar os dados: ${(e as Error).message}` };
    }
    if (!getDb().profiles.some((p) => p.id === data.user.id && p.active)) {
      await supabase!.auth.signOut();
      return { error: "Seu usuário ainda não foi liberado no estoque. Fale com o administrador." };
    }
    return { userId: data.user.id, needsMfa: false };
  },
  async signOut() {
    await supabase!.auth.signOut();
    await demoAuth.signOut();
    clearDb();
  },
};

/** Ao abrir o sistema: retoma o login salvo e carrega os dados. */
export async function restoreRemoteSession(): Promise<void> {
  const uid = (await supabase!.auth.getSession()).data.session?.user.id;
  if (!uid) return demoAuth.signOut();
  await hydrate();
  const saved = loadSession();
  saveSession(uid, saved?.userId === uid ? saved.companyId : undefined);
}

export function saveSession(userId: string, companyId?: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, companyId }));
  } catch {
    /* ignora */
  }
}
export function loadSession(): { userId: string; companyId?: string } | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const authPort: AuthPort = REMOTE ? supabaseAuth : demoAuth;
