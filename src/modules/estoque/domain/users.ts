// Desativar e excluir usuários. Quem já registrou alguma coisa não é apagado, só desativado, para o histórico continuar legível.
import { DomainError, audit, requireAdmin } from "./core";
import type { Db, Id } from "./types";

function target(db: Db, id: Id, by: Id) {
  requireAdmin(db, by, "gerenciar usuários");
  const u = db.profiles.find((x) => x.id === id);
  if (!u) throw new DomainError("usuario", "Usuário não encontrado.");
  if (id === by) throw new DomainError("proprio", "Você não pode desativar nem excluir o próprio usuário.");
  if (u.role === "admin" && u.active && db.profiles.filter((x) => x.role === "admin" && x.active).length <= 1) {
    throw new DomainError("ultimo_admin", "Não é possível remover o último administrador.");
  }
  return u;
}

export function setUserActive(db: Db, id: Id, active: boolean, by: Id) {
  const u = active ? db.profiles.find((x) => x.id === id) : target(db, id, by);
  if (!u) throw new DomainError("usuario", "Usuário não encontrado.");
  u.active = active;
  audit(db, by, active ? "usuario.reativado" : "usuario.desativado", id);
}

export function hasHistory(db: Db, id: Id): boolean {
  return (
    db.audit.some((a) => a.by === id) ||
    db.movements.some((m) => m.by === id) ||
    db.serialHistory.some((h) => h.by === id) ||
    db.orders.some((o) => o.requestedBy === id || o.approvedBy === id || o.responsibleId === id)
  );
}

export function deleteUser(db: Db, id: Id, by: Id) {
  const u = target(db, id, by);
  if (hasHistory(db, id)) throw new DomainError("historico", "Este usuário já tem registros no sistema. Desative em vez de excluir.");
  db.profiles = db.profiles.filter((x) => x.id !== id);
  audit(db, by, "usuario.excluido", u.email);
}
