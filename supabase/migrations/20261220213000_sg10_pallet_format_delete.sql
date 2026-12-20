-- Pestaña Formatos de palet: Hugo y los encargados pueden borrar un formato mal apuntado.
-- Para cambiarlo se borra y se apunta otra vez. Los demás solo lo ven.
create policy sg10_manual_formats_delete on public.sg10_manual_pallet_formats for delete to authenticated
  using ((select public.sg10_agu_level(workspace_id)) in ('owner','manager'));
grant delete on public.sg10_manual_pallet_formats to authenticated;
