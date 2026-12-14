-- Cadastro de produto ampliado: listas (grupo, categoria, centro de receitas), preços, medidas, dados fiscais e imagem.

create table public.est_lists (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('grupo','categoria','centro_receita')),
  name text not null,
  active boolean not null default true
);
create unique index est_lists_nome on public.est_lists (kind, lower(name));

alter table public.est_lists enable row level security;
create policy est_lists_sel on public.est_lists for select using (exists (select 1 from est_profiles p where p.user_id = auth.uid() and p.active));
create policy est_lists_mod on public.est_lists for all using (est_is_admin() or exists (select 1 from est_user_grants g where g.user_id = auth.uid() and g.area = 'estoque' and g.can_edit));

alter table public.est_products
  add column group_id uuid references public.est_lists(id),
  add column category_id uuid references public.est_lists(id),
  add column revenue_center_id uuid references public.est_lists(id),
  add column supplier_id uuid references public.est_suppliers(id),
  add column gross_weight numeric(12,3),
  add column net_weight numeric(12,3),
  add column length_cm numeric(10,1),
  add column width_cm numeric(10,1),
  add column height_cm numeric(10,1),
  add column cost_price numeric(14,2),
  add column sale_price numeric(14,2),
  add column image text,
  add column fiscal jsonb not null default '{}'::jsonb;

-- Tipos de produto: P venda, M material de consumo, S serviço, C ativo imobilizado.
alter table public.est_products drop constraint est_products_record_type_check;
alter table public.est_products add constraint est_products_record_type_check check (record_type in ('P','M','S','C'));
