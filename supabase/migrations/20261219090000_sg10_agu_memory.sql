-- Lo que Aguacatín aprende al hablar: «cuando oigas esto, quiere decir esto otro».
-- Lo enseñan el propietario y los encargados; sirve a todo el equipo. No guarda conversaciones.
create table public.sg10_agu_memory(
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  heard_key text not null,
  heard text not null check(length(heard) between 3 and 80),
  means text not null check(length(means) between 1 and 160),
  kind text not null check(kind in ('cliente','producto','puesto','persona','expresion')),
  told boolean not null default false,
  times integer not null default 1,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique(workspace_id,heard_key)
);
alter table public.sg10_agu_memory enable row level security;
revoke all on public.sg10_agu_memory from public,anon,authenticated;
grant select on public.sg10_agu_memory to authenticated;
create policy sg10_agu_memory_read on public.sg10_agu_memory for select to authenticated
  using((select public.sg10_agu_level(workspace_id)) in ('owner','manager'));

create function sg10_private.agu_key(value text) returns text
language sql immutable set search_path='' as $$
  select btrim(regexp_replace(translate(lower(coalesce(value,'')),'áàäâéèëêíìïîóòöôúùüûñç','aaaaeeeeiiiioooouuuunc'),'[^a-z0-9]+',' ','g'))
$$;

-- told: lo ha dicho la persona. Si no, se ha deducido al repasar la llamada, y nunca pisa lo que dijo una persona.
create function public.sg10_agu_learn(space uuid,items jsonb,told boolean default true) returns integer
language plpgsql security definer set search_path='' as $$
declare item jsonb; said text; meaning text; k text; done integer:=0; n integer;
begin
  if auth.uid() is null or coalesce(public.sg10_agu_level(space),'employee') not in ('owner','manager') then raise insufficient_privilege; end if;
  if told is null or items is null or jsonb_typeof(items)<>'array' then raise exception 'Nada que aprender'; end if;
  if jsonb_array_length(items) not between 1 and 10 then raise exception 'Aprende entre 1 y 10 cosas de una vez'; end if;
  for item in select value from jsonb_array_elements(items) loop
    said:=btrim(coalesce(item->>'heard','')); meaning:=btrim(coalesce(item->>'means','')); k:=sg10_private.agu_key(said);
    if length(k)<3 or length(said) not between 3 and 80 or length(meaning) not between 1 and 160 or k !~ '[a-z]'
      or k=sg10_private.agu_key(meaning) or coalesce(item->>'kind','') not in ('cliente','producto','puesto','persona','expresion') then
      if told then raise exception 'No puedo aprender «%»',left(said,80); end if;
      continue;
    end if;
    insert into public.sg10_agu_memory as m(workspace_id,heard_key,heard,means,kind,told,updated_by)
      values(space,k,said,meaning,item->>'kind',sg10_agu_learn.told,auth.uid())
    on conflict(workspace_id,heard_key) do update set
      times=case when sg10_private.agu_key(m.means)=sg10_private.agu_key(excluded.means) then m.times+1 else 1 end,
      heard=excluded.heard,means=excluded.means,kind=excluded.kind,told=m.told or excluded.told,updated_by=excluded.updated_by,updated_at=now()
      where excluded.told or not m.told or sg10_private.agu_key(m.means)=sg10_private.agu_key(excluded.means);
    get diagnostics n=row_count; done:=done+n;
  end loop;
  -- Se queda con lo dicho por personas y lo más usado.
  delete from public.sg10_agu_memory m where m.workspace_id=space and m.id in (
    select x.id from public.sg10_agu_memory x where x.workspace_id=space order by x.told desc,x.times desc,x.updated_at desc offset 200);
  return done;
end $$;

create function public.sg10_agu_forget(space uuid,said text) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if auth.uid() is null or coalesce(public.sg10_agu_level(space),'employee') not in ('owner','manager') then raise insufficient_privilege; end if;
  delete from public.sg10_agu_memory m where m.workspace_id=space and m.heard_key=sg10_private.agu_key(said);
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function sg10_private.agu_key(text),public.sg10_agu_learn(uuid,jsonb,boolean),public.sg10_agu_forget(uuid,text) from public,anon;
grant execute on function public.sg10_agu_learn(uuid,jsonb,boolean),public.sg10_agu_forget(uuid,text) to authenticated;
