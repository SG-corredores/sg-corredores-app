-- Los encargados también pueden apuntar cuántas cajas o sacos caben en un palet (Aguacatín se lo pregunta).
-- Solo añadir: no pueden cambiar ni borrar lo apuntado.
create policy sg10_manual_formats_manager_insert on public.sg10_manual_pallet_formats for insert to authenticated
  with check ((select public.sg10_agu_level(workspace_id))='manager' and created_by=(select auth.uid()));
