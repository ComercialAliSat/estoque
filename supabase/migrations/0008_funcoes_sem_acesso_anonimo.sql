-- Funções SECURITY DEFINER não podem ser chamadas sem login (aviso 0028 do verificador do Supabase).
revoke execute on function public.est_is_admin(), public.est_has_company(uuid), public.est_can(uuid, text, text), public.est_can_see_cost(uuid), public.est_close_conference(uuid) from public, anon;
grant execute on function public.est_is_admin(), public.est_has_company(uuid), public.est_can(uuid, text, text), public.est_can_see_cost(uuid), public.est_close_conference(uuid) to authenticated, service_role;
