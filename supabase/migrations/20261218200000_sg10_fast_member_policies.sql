-- Las reglas de acceso llamaban a sg_is_member() una vez por fila. Con miles de avisos
-- y pedidos, y muchos móviles a la vez, las consultas superaban el límite de 8 segundos.
-- Ahora los espacios del usuario se calculan una sola vez por consulta.
-- Quién puede ver o modificar cada dato no cambia; las reglas de escritura (with check) se conservan.
create or replace function sg10_private.my_workspaces() returns uuid[]
language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(m.workspace_id),'{}'::uuid[])
  from public.sg_members m where m.user_id=(select auth.uid())
$$;
revoke all on function sg10_private.my_workspaces() from public, anon;
grant execute on function sg10_private.my_workspaces() to authenticated;

alter policy sg_orders_access on public.sg_orders
  using (workspace_id=any((select sg10_private.my_workspaces())::uuid[]));
alter policy sg_purchases_access on public.sg_purchases
  using (workspace_id=any((select sg10_private.my_workspaces())::uuid[]));
alter policy sg_clients_access on public.sg_clients
  using (workspace_id=any((select sg10_private.my_workspaces())::uuid[]));
alter policy sg10_read_purchase_assignments on public.sg10_purchase_assignments
  using (workspace_id=any((select sg10_private.my_workspaces())::uuid[]));
alter policy sg10_events_read on public.sg10_events using (
  (not visible_to_clients and workspace_id=any((select sg10_private.my_workspaces())::uuid[])) or
  (visible_to_clients and exists (
    select 1 from public.sg10_company_users m where m.workspace_id=sg10_events.workspace_id and m.user_id=(select auth.uid())
    and ((sg10_events.client_id is not null and m.client_id=sg10_events.client_id)
      or (sg10_events.client_id is null and (cardinality(audience)=0 or m.client_id=any(audience))))
  ))
);
