-- Liga as demais telas ao banco: registros em documentos e gravação de cada operação numa transação só.

create table public.est_docs (
  collection text not null,
  id text not null,
  company_id uuid references public.est_companies(id),
  data jsonb not null,
  seq bigint generated always as identity,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
alter table public.est_docs enable row level security;
-- Só leitura pela API; quem grava é a função abaixo.
create policy est_docs_sel on public.est_docs for select using (
  case when company_id is null then exists (select 1 from est_profiles p where p.user_id = auth.uid() and p.active)
       else est_has_company(company_id) end);

-- Entradas e lotes passam a ser documentos; a série continua guardando o id deles.
alter table public.est_serials drop constraint est_serials_inbound_id_fkey;
alter table public.est_serials drop constraint est_serials_lot_id_fkey;

create or replace function public.est_apply_changes(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  r jsonb;
  g jsonb;
  v_company uuid;
  v_user uuid;
  v_n int;
begin
  if v_uid is null or not est_is_admin() then
    raise exception 'Por enquanto, só administradores podem gravar esta operação.';
  end if;
  perform pg_advisory_xact_lock(hashtext('est_apply_changes'));

  for r in select value from jsonb_array_elements(coalesce(p->'docs', '[]')) loop
    v_company := nullif(r->>'companyId', '')::uuid;
    if v_company is not null and not est_has_company(v_company) then raise exception 'Sem permissão para essa empresa.'; end if;
    insert into est_docs (collection, id, company_id, data) values (r->>'collection', r->>'id', v_company, r->'data')
    on conflict (collection, id) do update set company_id = excluded.company_id, data = excluded.data, updated_at = now();
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'deletes', '[]')) loop
    delete from est_docs d where d.collection = r->>'collection' and d.id = r->>'id' and (d.company_id is null or est_has_company(d.company_id));
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'serials', '[]')) loop
    if not est_has_company((r->>'ownerCompanyId')::uuid) then raise exception 'Sem permissão para essa empresa.'; end if;
    if jsonb_typeof(r->'prev') = 'object' then
      update est_serials set
        iccid = r->>'iccid', product_id = (r->>'productId')::uuid, owner_company_id = (r->>'ownerCompanyId')::uuid,
        location_id = (r->>'locationId')::uuid, custody = r->>'custody', commercial = r->>'commercial', technical = r->>'technical',
        inbound_id = (r->>'inboundId')::uuid, lot_id = (r->>'lotId')::uuid, purchase_price = (r->>'purchasePrice')::numeric,
        allocated_cost = coalesce((r->>'allocatedCost')::numeric, 0), assigned_cost = coalesce((r->>'assignedCost')::numeric, 0),
        cost = (r->>'cost')::numeric, cost_status = r->>'costStatus', reservation_id = (r->>'reservationId')::uuid
      where id = (r->>'id')::uuid and est_has_company(owner_company_id)
        and location_id is not distinct from (r->'prev'->>'locationId')::uuid and commercial = r->'prev'->>'commercial';
      get diagnostics v_n = row_count;
      if v_n = 0 then raise exception 'A série % foi alterada em outra janela. Atualize a página e tente de novo.', r->>'serial'; end if;
    else
      insert into est_serials (id, serial, iccid, product_id, owner_company_id, location_id, custody, commercial, technical, inbound_id, lot_id,
        purchase_price, allocated_cost, assigned_cost, cost, cost_status, reservation_id)
      values ((r->>'id')::uuid, r->>'serial', r->>'iccid', (r->>'productId')::uuid, (r->>'ownerCompanyId')::uuid, (r->>'locationId')::uuid, r->>'custody',
        r->>'commercial', r->>'technical', (r->>'inboundId')::uuid, (r->>'lotId')::uuid, (r->>'purchasePrice')::numeric,
        coalesce((r->>'allocatedCost')::numeric, 0), coalesce((r->>'assignedCost')::numeric, 0), (r->>'cost')::numeric, r->>'costStatus', (r->>'reservationId')::uuid);
    end if;
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'history', '[]')) loop
    insert into est_serial_history (serial_id, at, user_id, field, from_value, to_value, ref)
    values ((r->>'serialId')::uuid, coalesce((r->>'at')::timestamptz, now()), v_uid, r->>'field', r->>'from', r->>'to', r->>'ref');
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'movements', '[]')) loop
    if not est_has_company((r->>'companyId')::uuid) then raise exception 'Sem permissão para essa empresa.'; end if;
    insert into est_movements (id, company_id, product_id, serial_id, qty, kind, from_location_id, to_location_id, outcome, ref_type, ref_id, idempotency_key, reason, user_id, at, reversal_of)
    values ((r->>'id')::uuid, (r->>'companyId')::uuid, (r->>'productId')::uuid, (r->>'serialId')::uuid, (r->>'qty')::numeric, r->>'kind',
      (r->>'fromLocationId')::uuid, (r->>'toLocationId')::uuid, r->>'outcome', r->>'refType', r->>'refId', r->>'idempotencyKey', r->>'reason',
      v_uid, coalesce((r->>'at')::timestamptz, now()), (r->>'reversalOf')::uuid);
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'companies', '[]')) loop
    if not est_has_company((r->>'id')::uuid) then raise exception 'Sem permissão para essa empresa.'; end if;
    update est_companies set name = r->>'name', cnpj = r->>'cnpj', ie = r->>'ie', regime = r->>'regime', invoice_series = r->>'invoiceSeries',
      nfe_provider = r->>'nfeProvider', nfe_env = r->>'nfeEnv' where id = (r->>'id')::uuid;
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'profiles', '[]')) loop
    v_user := (r->>'id')::uuid;
    update est_profiles set name = r->>'name', role = r->>'role', active = (r->>'active')::boolean, can_see_cost = (r->>'canSeeCost')::boolean where user_id = v_user;
    if not found then raise exception 'Criar um login novo ainda é feito no painel do Supabase.'; end if;
    delete from est_user_grants where user_id = v_user;
    delete from est_user_companies where user_id = v_user;
    for g in select value from jsonb_array_elements(coalesce(r->'companyIds', '[]')) loop
      insert into est_user_companies (user_id, company_id) values (v_user, (g#>>'{}')::uuid);
    end loop;
    for g in select value from jsonb_array_elements(coalesce(r->'grants', '[]')) loop
      insert into est_user_grants (user_id, company_id, area, can_view, can_create, can_edit, can_approve, can_confirm, can_export)
      values (v_user, (g->>'companyId')::uuid, g->>'area', g->'actions' ? 'ver', g->'actions' ? 'criar', g->'actions' ? 'editar',
        g->'actions' ? 'aprovar', g->'actions' ? 'confirmar', g->'actions' ? 'exportar');
    end loop;
  end loop;

  for r in select value from jsonb_array_elements(coalesce(p->'deletedProfiles', '[]')) loop
    v_user := (r#>>'{}')::uuid;
    delete from est_user_grants where user_id = v_user;
    delete from est_user_companies where user_id = v_user;
    delete from est_profiles where user_id = v_user;
  end loop;

  if not exists (select 1 from est_profiles where user_id = v_uid and role = 'admin' and active) then
    raise exception 'Você não pode remover o próprio acesso de administrador.';
  end if;

  for r in select value from jsonb_array_elements(coalesce(p->'audit', '[]')) loop
    insert into est_audit_log (user_id, company_id, action, ref, detail)
    values (v_uid, (select id from est_companies where id::text = r->>'companyId'), r->>'action', r->>'ref', r->>'detail');
  end loop;
end $$;
revoke execute on function public.est_apply_changes(jsonb) from public, anon;
grant execute on function public.est_apply_changes(jsonb) to authenticated, service_role;
