-- Grava a nota de auditoria numa única transação (só administradores; idempotente).
create or replace function public.est_post_audit_note(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := (p->>'companyId')::uuid;
  v_location uuid := (p->>'locationId')::uuid;
  v_dir text := p->>'direction';
  v_reason text := p->>'reason';
  v_just text := trim(coalesce(p->>'justification', ''));
  v_key text := p->>'idempotencyKey';
  v_note uuid;
  v_number text;
  v_kind text;
  v_label text;
  v_loc_name text;
  v_loc_type text;
  it jsonb;
  v_line int := 0;
  prod est_products;
  s est_serials;
  v_codes text[];
  v_code text;
  v_seen text[] := '{}';
  v_qty numeric;
  v_cost numeric(14,2);
  v_balance numeric;
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (est_is_admin() and est_has_company(v_company)) then
    raise exception 'Somente administradores da empresa podem lançar nota de auditoria.';
  end if;
  perform pg_advisory_xact_lock(hashtext('est_audit_note'));
  select id into v_note from est_audit_notes where idempotency_key = v_key;
  if found then return v_note; end if;
  if v_dir not in ('entrada','saida') then raise exception 'Sentido inválido.'; end if;
  if v_reason not in ('saldo_inicial','acerto','garantia','troca','outro') or (v_dir = 'saida' and v_reason = 'saldo_inicial') then
    raise exception 'Motivo não vale para este sentido.';
  end if;
  if v_just = '' then raise exception 'Justificativa obrigatória.'; end if;
  select name, type into v_loc_name, v_loc_type from est_locations where id = v_location and company_id = v_company;
  if not found then raise exception 'Escolha o local da empresa.'; end if;
  if coalesce(jsonb_array_length(p->'items'), 0) = 0 then raise exception 'Adicione ao menos um item.'; end if;

  v_note := coalesce((p->>'id')::uuid, gen_random_uuid());
  select 'AUD-' || lpad((count(*) + 1)::text, 4, '0') into v_number from est_audit_notes;
  v_kind := case when v_reason = 'saldo_inicial' then 'abertura' else 'ajuste' end;
  v_label := case v_reason when 'saldo_inicial' then 'Saldo inicial (balanço)' when 'acerto' then 'Acerto de contagem'
                           when 'garantia' then 'Garantia' when 'troca' then 'Troca ou substituição' else 'Outro' end;
  insert into est_audit_notes (id, company_id, number, direction, reason, justification, location_id, idempotency_key, user_id)
  values (v_note, v_company, v_number, v_dir, v_reason, v_just, v_location, v_key, v_uid);

  for it in select value from jsonb_array_elements(p->'items') loop
    v_line := v_line + 1;
    select * into prod from est_products where id = (it->>'productId')::uuid;
    if not found then raise exception 'Produto não encontrado.'; end if;
    select coalesce(array_agg(upper(regexp_replace(x, '\s', '', 'g'))), '{}') into v_codes
      from jsonb_array_elements_text(coalesce(it->'serials', '[]'::jsonb)) x where trim(x) <> '';
    if prod.requires_serial then
      if cardinality(v_codes) = 0 then raise exception '%: leia as séries.', prod.name; end if;
      v_qty := cardinality(v_codes);
    else
      v_codes := '{}';
      v_qty := coalesce((it->>'qty')::numeric, 0);
    end if;
    if v_qty <= 0 then raise exception '%: informe a quantidade.', prod.name; end if;
    v_cost := coalesce((it->>'unitCost')::numeric, -1);
    if v_cost < 0 then raise exception 'Valores não podem ser negativos.'; end if;

    insert into est_audit_note_items (note_id, line, product_id, serials, qty, unit_cost, cfop, cst, icms, ipi, pis, cofins)
    values (v_note, v_line, prod.id, v_codes, v_qty, v_cost, it->>'cfop', it->>'cst',
            coalesce((it->>'icms')::numeric, 0), coalesce((it->>'ipi')::numeric, 0),
            coalesce((it->>'pis')::numeric, 0), coalesce((it->>'cofins')::numeric, 0));

    if not prod.requires_serial then
      if v_dir = 'saida' then
        select coalesce(sum(case when to_location_id = v_location then qty else 0 end), 0)
             - coalesce(sum(case when from_location_id = v_location then qty else 0 end), 0)
          into v_balance from est_movements where company_id = v_company and product_id = prod.id;
        if v_balance < v_qty then raise exception '%: saldo insuficiente no local.', prod.name; end if;
      end if;
      insert into est_movements (company_id, product_id, qty, kind, from_location_id, to_location_id, outcome, ref_type, ref_id, idempotency_key, reason, user_id)
      values (v_company, prod.id, v_qty, v_kind,
              case when v_dir = 'saida' then v_location end, case when v_dir = 'entrada' then v_location end,
              case when v_dir = 'saida' then 'ajuste' end, 'auditoria', v_note::text, v_note || ':item' || v_line, v_just, v_uid);
    end if;

    foreach v_code in array v_codes loop
      if v_code = any(v_seen) then raise exception 'Série % repetida na nota.', v_code; end if;
      v_seen := v_seen || v_code;
      select * into s from est_serials where serial = v_code for update;
      if v_dir = 'entrada' then
        if found then
          if s.location_id is not null then raise exception 'Série % já está no estoque.', v_code; end if;
          if s.owner_company_id <> v_company then raise exception 'Série % pertence à outra empresa.', v_code; end if;
          if s.product_id <> prod.id and exists (select 1 from est_movements m where m.serial_id = s.id and m.ref_type <> 'auditoria') then
            raise exception 'Série % está cadastrada em outro produto.', v_code;
          end if;
          update est_serials set product_id = prod.id, location_id = v_location, custody = v_loc_name, commercial = 'disponivel',
            technical = case when v_loc_type = 'quarentena' then 'quarentena' else technical end,
            purchase_price = v_cost, allocated_cost = 0, assigned_cost = 0, cost = v_cost, cost_status = 'definitivo'
          where id = s.id;
        else
          insert into est_serials (serial, product_id, owner_company_id, location_id, custody, commercial, technical, purchase_price, cost, cost_status)
          values (v_code, prod.id, v_company, v_location, v_loc_name, 'disponivel',
                  case when v_loc_type = 'quarentena' then 'quarentena' else 'bom' end, v_cost, v_cost, 'definitivo')
          returning * into s;
        end if;
        insert into est_serial_history (serial_id, user_id, field, from_value, to_value, ref) values
          (s.id, v_uid, 'local', '', v_location::text, v_note::text),
          (s.id, v_uid, 'custo', '', v_cost::text, v_note::text);
        insert into est_movements (company_id, product_id, serial_id, qty, kind, to_location_id, ref_type, ref_id, idempotency_key, reason, user_id)
        values (v_company, prod.id, s.id, 1, v_kind, v_location, 'auditoria', v_note::text, v_note || ':' || v_code, v_just, v_uid);
      else
        if not found then raise exception 'Série % não está cadastrada.', v_code; end if;
        if s.owner_company_id <> v_company then raise exception 'Série % pertence à outra empresa.', v_code; end if;
        if s.location_id is null then raise exception 'Série % não está no estoque.', v_code; end if;
        if s.commercial in ('comodato','reservado','em_transito') then raise exception 'Série % está em comodato, reserva ou trânsito.', v_code; end if;
        if s.product_id <> prod.id then raise exception 'Série % é de outro produto.', v_code; end if;
        insert into est_movements (company_id, product_id, serial_id, qty, kind, from_location_id, outcome, ref_type, ref_id, idempotency_key, reason, user_id)
        values (v_company, prod.id, s.id, 1, v_kind, s.location_id, 'ajuste', 'auditoria', v_note::text, v_note || ':' || v_code, v_just, v_uid);
        insert into est_serial_history (serial_id, user_id, field, from_value, to_value, ref) values
          (s.id, v_uid, 'local', s.location_id::text, '', v_note::text),
          (s.id, v_uid, 'comercial', s.commercial, 'baixado', v_note::text);
        update est_serials set location_id = null, commercial = 'baixado', custody = v_label where id = s.id;
      end if;
    end loop;
  end loop;

  insert into est_audit_log (user_id, company_id, action, ref, detail) values (v_uid, v_company, 'auditoria.' || v_dir, v_note::text, v_just);
  return v_note;
end $$;
revoke execute on function public.est_post_audit_note(jsonb) from public, anon;
grant execute on function public.est_post_audit_note(jsonb) to authenticated, service_role;
