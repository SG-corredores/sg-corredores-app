-- El cliente entra al tocar el enlace. Si luego quiere el icono en el iPhone, que guarda sus datos aparte,
-- su propia sesión prepara un acceso de un solo uso para ese icono, con su mismo nombre y permiso.
alter table sg10_private.direct_whatsapp_invites add column for_icon boolean not null default false;

create function public.sg10_client_icon_invite(space uuid,company text) returns text
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); token text;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'true'
    or not exists(select 1 from public.sg10_company_users c where c.workspace_id=space and c.client_id=company and c.user_id=actor) then
    raise insufficient_privilege;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  if (select count(*) from sg10_private.direct_whatsapp_invites i where i.created_by=actor and i.for_icon and i.used_at is not null)>=5 then
    raise exception 'Ya has puesto el icono varias veces. Pide otro enlace a SG Corredores.' using errcode='42501';
  end if;
  delete from sg10_private.direct_whatsapp_invites i where i.created_by=actor and i.for_icon and i.used_at is null;
  token:=encode(extensions.gen_random_bytes(32),'hex');
  insert into sg10_private.direct_whatsapp_invites(token_hash,workspace_id,client_id,created_by,for_icon,expires_at)
    values(extensions.digest(token,'sha256'),space,company,actor,true,now()+interval '1 day');
  return token;
end $$;
revoke all on function public.sg10_client_icon_invite(uuid,text) from public,anon;
grant execute on function public.sg10_client_icon_invite(uuid,text) to authenticated;

create or replace function sg10_private.redeem_direct_whatsapp_invite(p_token text,p_customer boolean) returns void
language plpgsql security definer set search_path='' as $$
declare
  invite sg10_private.direct_whatsapp_invites;
  recipient uuid := auth.uid();
  source public.sg10_company_users;
begin
  if recipient is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'true'
    or p_customer is null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise insufficient_privilege;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(recipient::text,0));
  select * into invite from sg10_private.direct_whatsapp_invites
    where token_hash=extensions.digest(p_token,'sha256')
    for update;
  if not found or (invite.client_id is not null) <> p_customer then
    raise exception 'Esta invitación no es válida' using errcode='42501';
  end if;
  if invite.used_at is not null then
    if invite.used_by=recipient and (
      (p_customer and exists(select 1 from public.sg10_company_users
        where workspace_id=invite.workspace_id and client_id=invite.client_id and user_id=recipient))
      or (not p_customer and exists(select 1 from public.sg_members
        where workspace_id=invite.workspace_id and user_id=recipient and role='employee'))
    ) then
      return;
    end if;
    raise exception 'Esta invitación ya se usó. Pide un enlace nuevo.' using errcode='42501';
  end if;
  if invite.for_icon then
    select * into source from public.sg10_company_users where workspace_id=invite.workspace_id and client_id=invite.client_id and user_id=invite.created_by;
  end if;
  if invite.expires_at<=now() or not (exists(
    select 1 from public.sg_members
    where workspace_id=invite.workspace_id and user_id=invite.created_by and role='owner'
  ) or (invite.client_id is not null and exists(
    select 1 from public.sg10_company_users where workspace_id=invite.workspace_id and client_id=invite.client_id and user_id=invite.created_by and (company_role='admin' or invite.for_icon)
  ))) then
    raise exception 'La invitación ha caducado o se ha revocado. Pide un enlace nuevo.' using errcode='42501';
  end if;

  if p_customer then
    if exists(select 1 from public.sg_members where user_id=recipient) then
      raise exception 'Abre el enlace desde un navegador sin sesión de empleado.' using errcode='42501';
    end if;
    insert into public.sg10_company_users(workspace_id, client_id, user_id, display_name, company_role)
      values(invite.workspace_id, invite.client_id, recipient, coalesce(source.display_name,invite.employee_name), coalesce(source.company_role,'employee')) on conflict do nothing;
  else
    if exists(select 1 from public.sg_members where user_id=recipient)
      or exists(select 1 from public.sg10_company_users where user_id=recipient) then
      raise exception 'Ya hay un acceso activo en este navegador. Abre el enlace en otro navegador.' using errcode='42501';
    end if;
    insert into public.sg_members(workspace_id, user_id, role)
      values(invite.workspace_id, recipient, 'employee');
  end if;
  update sg10_private.direct_whatsapp_invites
    set used_at=now(), used_by=recipient where token_hash=invite.token_hash;
end $$;
