-- Quién puede apuntar y borrar formatos de palet: Hugo, los encargados y una lista de personas
-- autorizadas (Jonny; Agus y la cuenta real de Javi se añadirán cuando se sepa cuál usan).
create table sg10_private.pallet_teachers(
  workspace_id uuid not null,
  user_id uuid not null,
  primary key(workspace_id,user_id),
  foreign key(workspace_id,user_id) references public.sg_members(workspace_id,user_id) on delete cascade
);
alter table sg10_private.pallet_teachers enable row level security;
revoke all on sg10_private.pallet_teachers from public,anon,authenticated;
insert into sg10_private.pallet_teachers
select workspace_id,user_id from public.sg_members where user_id='540ef131-2520-45ba-813f-df5111fe0697';

create function public.sg10_can_teach_pallets(space uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(public.sg10_agu_level(space) in ('owner','manager'),false)
    or exists(select 1 from sg10_private.pallet_teachers t where t.workspace_id=space and t.user_id=auth.uid())
$$;
revoke all on function public.sg10_can_teach_pallets(uuid) from public,anon;
grant execute on function public.sg10_can_teach_pallets(uuid) to authenticated;

drop policy if exists sg10_manual_formats_manager_insert on public.sg10_manual_pallet_formats;
drop policy if exists sg10_jonny_manual_training on public.sg10_manual_pallet_formats;
create policy sg10_manual_formats_teacher_insert on public.sg10_manual_pallet_formats for insert to authenticated
  with check ((select public.sg10_can_teach_pallets(workspace_id)) and created_by=(select auth.uid()));
create policy sg10_manual_formats_delete on public.sg10_manual_pallet_formats for delete to authenticated
  using ((select public.sg10_can_teach_pallets(workspace_id)));
grant delete on public.sg10_manual_pallet_formats to authenticated;
