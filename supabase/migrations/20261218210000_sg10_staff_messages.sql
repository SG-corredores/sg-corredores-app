-- Recados privados entre dos personas del equipo, y registro de avisos que funciona
-- aunque el móvil estuviera apuntado a una cuenta antigua.
create table public.sg10_staff_messages(
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  sender uuid not null,
  recipient uuid not null,
  body text not null check (length(btrim(body)) between 1 and 500),
  reply_to uuid references public.sg10_staff_messages(id) on delete set null,
  request uuid not null,
  created_at timestamptz not null default now(),
  -- read_at: la persona ha tocado Oído, Hecho o ha contestado. alerted_at: se avisó a quien lo envió de que no lo confirma.
  read_at timestamptz,
  alerted_at timestamptz,
  check (sender<>recipient),
  unique(sender,request),
  foreign key (workspace_id,sender) references public.sg_members(workspace_id,user_id) on delete cascade,
  foreign key (workspace_id,recipient) references public.sg_members(workspace_id,user_id) on delete cascade
);
create index sg10_staff_messages_inbox on public.sg10_staff_messages(recipient,created_at desc);
create index sg10_staff_messages_sent on public.sg10_staff_messages(sender,created_at desc);
create index sg10_staff_messages_reply on public.sg10_staff_messages(reply_to) where reply_to is not null;
create index sg10_staff_messages_waiting on public.sg10_staff_messages(created_at) where read_at is null and alerted_at is null and reply_to is null;
alter table public.sg10_staff_messages enable row level security;
revoke all on public.sg10_staff_messages from public,anon,authenticated;
grant select on public.sg10_staff_messages to authenticated;
-- Solo los ven quien lo envía y quien lo recibe. Se escriben únicamente con las funciones de abajo.
create policy sg10_staff_messages_own on public.sg10_staff_messages for select to authenticated using (
  (sender=(select auth.uid()) or recipient=(select auth.uid()))
  and workspace_id=any((select sg10_private.my_workspaces())::uuid[]));
alter publication supabase_realtime add table public.sg10_staff_messages;

create table sg10_private.staff_message_push(
  id bigint generated always as identity primary key,
  message_id uuid not null references public.sg10_staff_messages(id) on delete cascade,
  subscription_id uuid references public.sg_push_subscriptions(id) on delete cascade,
  device_token text references public.sg10_native_push_devices(token) on delete cascade,
  attempts integer not null default 0,
  repeats integer not null default 0,
  alert boolean not null default false,
  due_at timestamptz not null default now(),
  lease uuid,
  check (num_nonnulls(subscription_id,device_token)=1)
);
create index staff_message_push_due on sg10_private.staff_message_push(due_at);
create index staff_message_push_message on sg10_private.staff_message_push(message_id);
create index staff_message_push_subscription on sg10_private.staff_message_push(subscription_id);
create index staff_message_push_device on sg10_private.staff_message_push(device_token);
alter table sg10_private.staff_message_push enable row level security;

-- A quién se le puede mandar: por cada nombre, la cuenta usada más recientemente.
create function public.sg10_message_people(space uuid) returns table(id uuid,name text,push boolean,last_seen timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.sg_is_member(space),false) then raise insufficient_privilege; end if;
  return query
  select p.user_id,p.display_name,
    exists(select 1 from public.sg_push_subscriptions s where s.workspace_id=space and s.user_id=p.user_id)
      or exists(select 1 from public.sg10_native_push_devices d where d.workspace_id=space and d.user_id=p.user_id),p.seen
  from (
    select distinct on (lower(btrim(n.display_name))) m.user_id,n.display_name,s.seen
    from public.sg_members m join public.sg10_staff_names n on n.workspace_id=m.workspace_id and n.user_id=m.user_id
    cross join lateral (select max(coalesce(a.refreshed_at at time zone 'UTC',a.updated_at,a.created_at)) seen from auth.sessions a where a.user_id=m.user_id) s
    where m.workspace_id=space and m.user_id<>auth.uid() and s.seen is not null and btrim(n.display_name)<>''
    order by lower(btrim(n.display_name)),s.seen desc
  ) p order by p.display_name;
end $$;

create function public.sg10_send_staff_message(space uuid,to_user uuid,message text,request uuid,reply uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare actor uuid:=auth.uid(); content text:=btrim(coalesce(message,'')); entry public.sg10_staff_messages; devices integer;
begin
  if actor is null or not coalesce(public.sg_is_member(space),false) then raise insufficient_privilege; end if;
  if sg10_send_staff_message.request is null or length(content) not between 1 and 500 then raise exception 'El recado debe tener entre 1 y 500 letras' using errcode='22023'; end if;
  if to_user=actor or not exists(select 1 from public.sg_members m where m.workspace_id=space and m.user_id=to_user) then
    raise exception 'Esa persona no está en el equipo' using errcode='22023'; end if;
  if reply is not null and not exists(select 1 from public.sg10_staff_messages o where o.id=reply and o.workspace_id=space and o.recipient=actor and o.sender=to_user) then
    raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended('recado/'||actor::text,0));
  select * into entry from public.sg10_staff_messages o where o.sender=actor and o.request=sg10_send_staff_message.request;
  if found then
    if entry.recipient<>to_user or entry.body<>content then raise exception 'La referencia del recado ya está en uso' using errcode='22023'; end if;
    return jsonb_build_object('id',entry.id,'repeated',true);
  end if;
  if (select count(*) from public.sg10_staff_messages o where o.sender=actor and o.created_at>now()-interval '10 minutes')>=30 then
    raise exception 'Demasiados recados seguidos. Espera unos minutos.' using errcode='54000'; end if;
  insert into public.sg10_staff_messages(workspace_id,sender,recipient,body,reply_to,request)
    values(space,actor,to_user,content,reply,sg10_send_staff_message.request) returning * into entry;
  insert into sg10_private.staff_message_push(message_id,subscription_id)
    select entry.id,s.id from public.sg_push_subscriptions s where s.workspace_id=space and s.user_id=to_user;
  get diagnostics devices=row_count;
  insert into sg10_private.staff_message_push(message_id,device_token)
    select entry.id,d.token from public.sg10_native_push_devices d where d.workspace_id=space and d.user_id=to_user;
  return jsonb_build_object('id',entry.id,'push',devices>0 or found);
end $$;

create function public.sg10_read_staff_message(message uuid) returns void
language sql security definer set search_path='' as $$
  update public.sg10_staff_messages set read_at=now() where id=message and recipient=(select auth.uid()) and read_at is null
$$;

-- El móvil que tiene la dirección de avisos es de quien ha entrado ahora, no de la cuenta anterior.
create function public.sg10_register_push(space uuid,endpoint text,p256dh text,auth_key text) returns void
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare actor uuid:=auth.uid();
begin
  if actor is null or not (coalesce(public.sg_is_member(space),false) or coalesce(sg10_private.has_company(space),false)) then raise insufficient_privilege; end if;
  if coalesce(sg10_register_push.endpoint,'') !~ '^https://[^[:space:]]+$' or length(sg10_register_push.endpoint)>2000 or length(coalesce(sg10_register_push.p256dh,'')) not between 20 and 300
    or length(coalesce(auth_key,'')) not between 8 and 100 then raise exception 'Registro de avisos no válido' using errcode='22023'; end if;
  -- Solo quien conoce la clave secreta de ese dispositivo puede cambiarlo de cuenta.
  if exists(select 1 from public.sg_push_subscriptions s where s.endpoint=sg10_register_push.endpoint and s.user_id<>actor
    and (s.auth<>auth_key or s.p256dh<>sg10_register_push.p256dh)) then raise insufficient_privilege; end if;
  delete from public.sg_push_subscriptions s where s.endpoint=sg10_register_push.endpoint and (s.user_id<>actor or s.workspace_id<>space);
  insert into public.sg_push_subscriptions as s(workspace_id,user_id,endpoint,p256dh,auth) values(space,actor,sg10_register_push.endpoint,sg10_register_push.p256dh,auth_key)
    on conflict(endpoint) do update set p256dh=excluded.p256dh,auth=excluded.auth where s.user_id=actor;
end $$;

create function public.sg10_claim_staff_message_push(p_limit integer default 24)
returns table(job_id bigint,lease_token uuid,endpoint text,p256dh text,auth_key text,device_token text,message_id uuid,body text,person text,addressee text,kind text)
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
begin
  -- A los 10 minutos sin confirmar, se avisa a quien lo envió.
  with late as (
    update public.sg10_staff_messages m set alerted_at=now() where m.read_at is null and m.alerted_at is null and m.reply_to is null
      and m.created_at<now()-interval '10 minutes' returning m.id,m.workspace_id,m.sender
  ), web as (
    insert into sg10_private.staff_message_push(message_id,subscription_id,alert)
    select l.id,s.id,true from late l join public.sg_push_subscriptions s on s.workspace_id=l.workspace_id and s.user_id=l.sender
  )
  insert into sg10_private.staff_message_push(message_id,device_token,alert)
    select l.id,d.token,true from late l join public.sg10_native_push_devices d on d.workspace_id=l.workspace_id and d.user_id=l.sender;
  return query
  with selected as (
    select j.id from sg10_private.staff_message_push j where j.due_at<=now() and j.attempts<8
    order by j.due_at,j.id limit least(greatest(coalesce(p_limit,24),1),40) for update skip locked
  ), claimed as (
    update sg10_private.staff_message_push j set attempts=j.attempts+1,due_at=now()+interval '2 minutes',lease=gen_random_uuid()
    from selected q where j.id=q.id returning j.*
  )
  -- Si ya lo ha confirmado, o el dispositivo ya no es suyo, no se envía.
  select j.id,j.lease,case when m.read_at is null and s.user_id=t.target then s.endpoint end,s.p256dh,s.auth,
    case when m.read_at is null and d.user_id=t.target then d.token end,m.id,m.body,n.display_name,own.display_name,
    case when j.alert then 'alert' when m.reply_to is not null then 'reply' when j.repeats>0 then 'repeat' else 'message' end
  from claimed j join public.sg10_staff_messages m on m.id=j.message_id
  cross join lateral (select case when j.alert then m.sender else m.recipient end target,case when j.alert then m.recipient else m.sender end other) t
  left join public.sg_push_subscriptions s on s.id=j.subscription_id
  left join public.sg10_native_push_devices d on d.token=j.device_token
  left join public.sg10_staff_names n on n.workspace_id=m.workspace_id and n.user_id=t.other
  left join public.sg10_staff_names own on own.workspace_id=m.workspace_id and own.user_id=t.target;
end $$;
create function public.sg10_finish_staff_message_push(p_id bigint,p_lease uuid,p_result text) returns void
language plpgsql security definer set search_path='' as $$
declare job sg10_private.staff_message_push;
begin
  select * into job from sg10_private.staff_message_push j where j.id=p_id and j.lease=p_lease for update;
  if not found then return; end if;
  if p_result='retry' and job.attempts<8 then
    update sg10_private.staff_message_push set due_at=now()+make_interval(secs=>least(1800,20*power(2,job.attempts))::int),lease=null where id=p_id;
    return;
  end if;
  -- Vuelve a sonar cada 5 minutos hasta que lo confirme. Tope de 3 horas, por si el móvil está olvidado.
  if p_result='done' and not job.alert and job.repeats<36 and exists(
    select 1 from public.sg10_staff_messages m where m.id=job.message_id and m.read_at is null and m.reply_to is null) then
    update sg10_private.staff_message_push set repeats=job.repeats+1,attempts=0,lease=null,
      due_at=now()+interval '5 minutes' where id=p_id;
    return;
  end if;
  delete from sg10_private.staff_message_push where id=p_id;
  if p_result='gone' then
    delete from public.sg_push_subscriptions where id=job.subscription_id;
    delete from public.sg10_native_push_devices where token=job.device_token;
  end if;
end $$;

revoke all on function public.sg10_message_people(uuid),public.sg10_send_staff_message(uuid,uuid,text,uuid,uuid),public.sg10_read_staff_message(uuid),
  public.sg10_register_push(uuid,text,text,text),public.sg10_claim_staff_message_push(integer),public.sg10_finish_staff_message_push(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.sg10_message_people(uuid),public.sg10_send_staff_message(uuid,uuid,text,uuid,uuid),public.sg10_read_staff_message(uuid),
  public.sg10_register_push(uuid,text,text,text) to authenticated;
grant execute on function public.sg10_claim_staff_message_push(integer),public.sg10_finish_staff_message_push(bigint,uuid,text) to service_role;
