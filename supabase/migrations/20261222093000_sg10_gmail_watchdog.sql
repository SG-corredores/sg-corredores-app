-- Aviso si Gmail se desconecta: every 10 minutes, look at the answers of the Gmail import (every 3 minutes).
-- If Google refused the authorisation twice in the last 15 minutes, tell the owner on the phone (once every 6 hours).
create or replace function sg10_private.gmail_watchdog() returns void
language plpgsql volatile security definer set search_path to '' as $$
declare
  space uuid := 'abcdbeef-08b8-4d42-ac70-07ac691ae59a';
  fails integer;
  made bigint;
begin
  select count(*) into fails from net._http_response r
  where r.created > now() - interval '15 minutes'
    and (r.content like '%no ha renovado la autorizaci%' or r.content like '%Gmail necesita autorizaci%');
  if fails < 2 then return; end if;
  if exists (select 1 from public.sg10_events e where e.workspace_id = space and e.kind = 'gmail_desconectado'
             and e.created_at > now() - interval '6 hours') then return; end if;
  insert into public.sg10_events(workspace_id, kind, client_name, article, target)
  values (space, 'gmail_desconectado', 'Gmail', 'Vuelve a conectarlo en Ajustes · Gmail de empresa', 'ajustes')
  returning id into made;
  insert into sg10_private.native_push_jobs(event_id, device_token, workspace_id, user_id)
  select made, d.token, d.workspace_id, d.user_id from public.sg10_native_push_devices d
  join public.sg_members m on m.workspace_id = d.workspace_id and m.user_id = d.user_id and m.role = 'owner'
  where d.workspace_id = space
  on conflict do nothing;
  insert into sg10_private.push_jobs(event_id, subscription_id)
  select made, s.id from public.sg_push_subscriptions s
  join public.sg_members m on m.workspace_id = s.workspace_id and m.user_id = s.user_id and m.role = 'owner'
  where s.workspace_id = space
  on conflict do nothing;
end $$;
revoke all on function sg10_private.gmail_watchdog() from public, anon, authenticated;

select cron.schedule('sg10-gmail-watchdog', '*/10 * * * *', 'select sg10_private.gmail_watchdog()');
