-- Cola de Gmail sin atascos y avisos al móvil del propietario.
-- When each attachment first failed: decides how long to wait before trying again and when to tell the owner.
alter table public.sg10_gmail_pending add column if not exists first_at timestamptz not null default now();
update public.sg10_gmail_pending set first_at=least(first_at,received_day::timestamp at time zone 'Europe/Madrid')
where received_day<(now() at time zone 'Europe/Madrid')::date;

-- Scans of up to 20 MB.
update storage.buckets set file_size_limit=20000000 where id='sg10-facturas-originales' and file_size_limit<20000000;

create or replace function sg10_private.owner_alert(space uuid, alert text, title text, detail text, goto_page text) returns void
language plpgsql volatile security definer set search_path to '' as $$
declare made bigint;
begin
  if exists (select 1 from public.sg10_events e where e.workspace_id = space and e.kind = alert
             and e.created_at > now() - interval '6 hours') then return; end if;
  insert into public.sg10_events(workspace_id, kind, client_name, article, target)
  values (space, alert, title, detail, goto_page) returning id into made;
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
revoke all on function sg10_private.owner_alert(uuid,text,text,text,text) from public, anon, authenticated;

-- Every 10 minutes. Each alert is sent at most once every 6 hours.
create or replace function sg10_private.gmail_watchdog() returns void
language plpgsql volatile security definer set search_path to '' as $$
declare
  space uuid := 'abcdbeef-08b8-4d42-ac70-07ac691ae59a';
  unauthorised integer; ai_stopped integer; stuck integer;
begin
  select count(*) filter (where r.content like '%no ha renovado la autorizaci%' or r.content like '%Gmail necesita autorizaci%'),
    count(*) filter (where r.content like '%"ia_parada":%')
  into unauthorised, ai_stopped from net._http_response r where r.created > now() - interval '15 minutes';
  if unauthorised >= 2 then
    perform sg10_private.owner_alert(space, 'gmail_desconectado', 'Gmail', 'Vuelve a conectarlo en Ajustes · Gmail de empresa', 'ajustes');
  end if;
  if ai_stopped >= 2 then
    perform sg10_private.owner_alert(space, 'ia_sin_saldo', 'OpenAI', 'Revisa el saldo. Las facturas esperan y entrarán solas', 'facturas');
    return;
  end if;
  -- Only what has got stuck recently: older mail has already been announced.
  select count(distinct p.message_id) into stuck from public.sg10_gmail_pending p
  where p.workspace_id = space and p.first_at between now() - interval '7 hours' and now() - interval '30 minutes';
  if stuck > 0 then
    perform sg10_private.owner_alert(space, 'gmail_atascado', 'Gmail',
      case when stuck = 1 then '1 correo lleva' else stuck || ' correos llevan' end || ' más de 30 minutos sin poder leerse', 'facturas');
  end if;
end $$;
revoke all on function sg10_private.gmail_watchdog() from public, anon, authenticated;
