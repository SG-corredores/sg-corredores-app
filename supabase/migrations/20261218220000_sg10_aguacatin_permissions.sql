-- Quién puede qué al hablar con Aguacatín, revisión de la app y lista de mejoras.
-- owner: todo. manager: gestiona pedidos, recados, radar, comisiones y facturas, pero no la app. employee: solo consulta.
create table sg10_private.agu_managers(
  workspace_id uuid not null,
  user_id uuid not null,
  primary key(workspace_id,user_id),
  foreign key(workspace_id,user_id) references public.sg_members(workspace_id,user_id) on delete cascade
);
alter table sg10_private.agu_managers enable row level security;
revoke all on sg10_private.agu_managers from public,anon,authenticated;
-- Javi (padre de Hugo): la cuenta que ya tenía acceso al radar.
insert into sg10_private.agu_managers
select workspace_id,user_id from public.sg_members where user_id='f6254109-e393-4a01-9bc1-5f39a0230367';

create table sg10_private.live_calls(
  workspace_id uuid not null,
  user_id uuid not null,
  started_at timestamptz not null default now()
);
create index live_calls_user on sg10_private.live_calls(user_id,started_at);
alter table sg10_private.live_calls enable row level security;
revoke all on sg10_private.live_calls from public,anon,authenticated;

create function public.sg10_agu_level(space uuid) returns text
language sql stable security definer set search_path='' as $$
  select case
    when m.role='owner' and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then 'owner'
    when exists(select 1 from sg10_private.agu_managers g where g.workspace_id=m.workspace_id and g.user_id=m.user_id)
      and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then 'manager'
    else 'employee' end
  from public.sg_members m where m.workspace_id=space and m.user_id=auth.uid()
$$;

-- Abre una llamada: dice el nivel y el nombre, y pone un tope diario a los empleados porque cada minuto se paga.
create function public.sg10_live_open(space uuid,preview boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare level text:=public.sg10_agu_level(space); made integer;
begin
  if level is null then raise insufficient_privilege; end if;
  if preview then return jsonb_build_object('level',level); end if;
  perform pg_advisory_xact_lock(hashtextextended('sg10_live:'||auth.uid()::text,0));
  delete from sg10_private.live_calls where started_at<now()-interval '90 days';
  select count(*) into made from sg10_private.live_calls c where c.workspace_id=space and c.user_id=auth.uid()
    and c.started_at>=date_trunc('day',now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
  if level='employee' and made>=20 then return jsonb_build_object('level',level,'full',true); end if;
  insert into sg10_private.live_calls(workspace_id,user_id) values(space,auth.uid());
  return jsonb_build_object('level',level,'name',(select n.display_name from public.sg10_staff_names n where n.workspace_id=space and n.user_id=auth.uid()));
end $$;

create table public.sg10_improvements(
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  body text not null check(length(btrim(body)) between 1 and 1000),
  done boolean not null default false,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index sg10_improvements_open on public.sg10_improvements(workspace_id,created_at desc);
alter table public.sg10_improvements enable row level security;
revoke all on public.sg10_improvements from public,anon,authenticated;
grant select,insert on public.sg10_improvements to authenticated;
create policy sg10_improvements_read on public.sg10_improvements for select to authenticated using((select public.sg10_agu_level(workspace_id))='owner');
create policy sg10_improvements_add on public.sg10_improvements for insert to authenticated with check((select public.sg10_agu_level(workspace_id))='owner' and created_by=(select auth.uid()) and not done);

-- Estado de la app para el propietario. Solo cuenta cosas: no devuelve contenidos ni claves.
create function public.sg10_app_health(space uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; day date:=(now() at time zone 'Europe/Madrid')::date; midnight timestamptz:=((now() at time zone 'Europe/Madrid')::date)::timestamp at time zone 'Europe/Madrid';
begin
  if public.sg10_agu_level(space) is distinct from 'owner' then raise insufficient_privilege; end if;
  select jsonb_build_object(
    'gmail',jsonb_build_object(
      'ultima_lectura',(select c.updated_at from public.sg10_gmail_cursor c where c.workspace_id=space),
      'correos_24h',(select count(*) from public.sg10_gmail_messages g where g.workspace_id=space and g.processed_at>now()-interval '24 hours'),
      'adjuntos_sin_leer_7d',(select count(*) from public.sg10_gmail_pending g where g.workspace_id=space and g.updated_at>now()-interval '7 days')),
    'facturas_hoy',(select count(*) from public.sg_invoices i where i.workspace_id=space and i.created_at>=midnight),
    'radar',(select jsonb_build_object('fecha',b.report_date,'actualizado',b.updated_at,'precios',jsonb_array_length(coalesce(b.report->'quotes','[]')))
      from public.sg10_market_briefs b where b.workspace_id=space order by b.report_date desc limit 1),
    'avisos',jsonb_build_object(
      'atascados',(select count(*) from sg10_private.push_jobs j where j.due_at<now()-interval '10 minutes')
        +(select count(*) from sg10_private.native_push_jobs j where j.workspace_id=space and j.due_at<now()-interval '10 minutes'),
      'recados_sin_confirmar',(select count(*) from public.sg10_staff_messages m where m.workspace_id=space and m.read_at is null and m.reply_to is null and m.created_at between now()-interval '24 hours' and now()-interval '10 minutes'),
      'sin_activar',(select coalesce(jsonb_agg(distinct a.display_name),'[]') from (
        select distinct n.display_name from public.sg10_staff_names n join public.sg10_order_audit o on o.workspace_id=n.workspace_id and o.actor=n.user_id and o.created_at>now()-interval '7 days'
        where n.workspace_id=space and not exists(select 1 from public.sg_push_subscriptions s where s.workspace_id=space and s.user_id=n.user_id)
          and not exists(select 1 from public.sg10_native_push_devices d where d.workspace_id=space and d.user_id=n.user_id)) a)),
    'llamadas_hoy',(select count(*) from sg10_private.live_calls c where c.workspace_id=space and c.started_at>=midnight),
    'mejoras_apuntadas',(select count(*) from public.sg10_improvements i where i.workspace_id=space and not i.done),
    'fecha',day) into result;
  -- Tareas automáticas y respuestas de los servicios, si la base de datos guarda ese registro.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select $1||jsonb_build_object('tareas_fallidas_24h',coalesce((select jsonb_object_agg(x.jobname,x.n) from (
      select j.jobname,count(*) n from cron.job_run_details r join cron.job j on j.jobid=r.jobid
      where r.runid>(select max(runid)-6000 from cron.job_run_details) and r.start_time>now()-interval '24 hours' and r.status='failed' group by 1) x),'{}'))$q$ into result using result;
  end if;
  if to_regclass('net._http_response') is not null then
    execute $q$select $1||jsonb_build_object('servicios_2h',(select jsonb_build_object('correctas',count(*) filter(where status_code between 200 and 299),
      'con_error',count(*) filter(where status_code not between 200 and 299 or status_code is null),
      'ultimo_error',max(created) filter(where status_code not between 200 and 299 or status_code is null))
      from net._http_response where created>now()-interval '2 hours'))$q$ into result using result;
  end if;
  return result;
end $$;

revoke all on function public.sg10_agu_level(uuid),public.sg10_live_open(uuid,boolean),public.sg10_app_health(uuid) from public,anon;
grant execute on function public.sg10_agu_level(uuid),public.sg10_live_open(uuid,boolean),public.sg10_app_health(uuid) to authenticated;
