/** "supabase" = banco real; qualquer outro valor = demonstração no navegador. */
export const REMOTE = import.meta.env.VITE_ESTOQUE_DATA_MODE === "supabase";

/** Telas que já gravam no banco. As outras ficam escondidas, para ninguém lançar algo que se perderia. */
export const REMOTE_SCREENS = new Set([
  "A01", "A06", "A07",
  "C01", "C02", "C03", "C04", "C08", "C09", "C16", "C10", "C11", "C12", "C13", "C14",
  "H01", "H02", "H03", "H08", "H09", "H10",
]);
export const isAvailable = (code: string) => !REMOTE || REMOTE_SCREENS.has(code);
