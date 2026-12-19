-- La función de voz lee lo aprendido con su propio permiso: sin esto la llamada funciona, pero no lo usa.
grant select on public.sg10_agu_memory to service_role;
-- Para preguntar a qué hora se apuntó algo sin recorrer todo el historial.
create index sg10_order_audit_created on public.sg10_order_audit(workspace_id,created_at desc) where field='Pedido creado';
