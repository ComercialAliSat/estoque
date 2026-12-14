-- Notas de auditoria (H08 a H10): entrada e saída manuais, sem valor fiscal. Só administradores; imutáveis.

create table public.est_audit_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.est_companies(id),
  number text not null unique,
  direction text not null check (direction in ('entrada','saida')),
  reason text not null check (reason in ('saldo_inicial','acerto','garantia','troca','outro')),
  justification text not null check (length(trim(justification)) > 0),
  location_id uuid not null references public.est_locations(id),
  idempotency_key text not null unique,
  user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.est_audit_note_items (
  note_id uuid not null references public.est_audit_notes(id),
  line int not null,
  product_id uuid not null references public.est_products(id),
  serials text[] not null default '{}',
  qty numeric not null check (qty > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  cfop text, cst text,
  icms numeric(7,4) not null default 0 check (icms >= 0),
  ipi numeric(7,4) not null default 0 check (ipi >= 0),
  pis numeric(7,4) not null default 0 check (pis >= 0),
  cofins numeric(7,4) not null default 0 check (cofins >= 0),
  primary key (note_id, line)
);

create trigger est_audit_notes_immutable before update or delete on public.est_audit_notes
  for each row execute function public.est_block_mutation();
create trigger est_audit_note_items_immutable before update or delete on public.est_audit_note_items
  for each row execute function public.est_block_mutation();

alter table public.est_audit_notes enable row level security;
create policy est_audit_notes_sel on public.est_audit_notes for select using (est_is_admin() and est_has_company(company_id));
create policy est_audit_notes_ins on public.est_audit_notes for insert with check (est_is_admin() and est_has_company(company_id) and user_id = auth.uid());

alter table public.est_audit_note_items enable row level security;
create policy est_audit_note_items_sel on public.est_audit_note_items for select
  using (exists (select 1 from public.est_audit_notes n where n.id = note_id and est_is_admin() and est_has_company(n.company_id)));
create policy est_audit_note_items_ins on public.est_audit_note_items for insert
  with check (exists (select 1 from public.est_audit_notes n where n.id = note_id and est_is_admin() and est_has_company(n.company_id)));
