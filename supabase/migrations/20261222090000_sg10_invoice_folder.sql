-- Carpeta de facturas: the Gmail invoices of each client, shown in their Zona Clientes and sent by email.
create table if not exists sg10_private.invoice_shares (
  workspace_id uuid not null,
  invoice_id uuid not null,
  client_id text not null,
  shared_by uuid not null,
  shared_at timestamptz not null default now(),
  emailed_to text,
  emailed_at timestamptz,
  primary key (invoice_id, client_id)
);
create index if not exists invoice_shares_client on sg10_private.invoice_shares (workspace_id, client_id);
revoke all on sg10_private.invoice_shares from public, anon, authenticated;

create or replace function public.sg10_can_use_invoice_folder(space uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.sg10_can_edit_commissions(space) or public.sg10_can_read_mail(space);
$$;

-- Invoices whose client (as the commissions see it) is this client, in a period.
create or replace function public.sg10_client_invoice_folder(space uuid, client text, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare lookup jsonb;
begin
  if not public.sg10_can_use_invoice_folder(space) then raise insufficient_privilege; end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>366 then raise invalid_parameter_value; end if;
  lookup := sg10_private.commission_client_lookup_learned(space);
  return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'number',coalesce(nullif(i.invoice_data->>'numero',''),i.invoice_number),
      'kind',i.invoice_data->>'tipo','supplier',i.invoice_data->>'proveedor','date',left(i.invoice_data->>'fecha',10),
      'total',i.invoice_data->'total','hash',i.sg10_pdf_hash,'shared',s.invoice_id is not null,
      'emailed_to',s.emailed_to,'emailed_at',s.emailed_at) order by i.invoice_data->>'fecha' desc, i.created_at desc),'[]'::jsonb)
    from public.sg_invoices i
    left join sg10_private.invoice_shares s on s.invoice_id=i.id and s.client_id=client
    where i.workspace_id=space and i.invoice_data->>'tipo' in ('factura','abono') and i.status in ('pending','approved')
      and left(i.invoice_data->>'fecha',10) between from_day::text and to_day::text
      and sg10_private.commission_client_from_lookup_learned(lookup,i.invoice_data)=client);
end $$;

create or replace function public.sg10_share_invoice(space uuid, invoice uuid, client text, visible boolean)
returns void language plpgsql volatile security definer set search_path to '' as $$
begin
  if not public.sg10_can_use_invoice_folder(space) then raise insufficient_privilege; end if;
  if not exists (select 1 from public.sg_invoices i where i.workspace_id=space and i.id=invoice) then raise invalid_parameter_value using message='Factura no encontrada'; end if;
  if not exists (select 1 from public.sg_clients c where c.workspace_id=space and c.id=client) then raise invalid_parameter_value using message='Cliente no encontrado'; end if;
  if visible then
    insert into sg10_private.invoice_shares(workspace_id,invoice_id,client_id,shared_by) values (space,invoice,client,auth.uid())
    on conflict (invoice_id,client_id) do nothing;
  else
    delete from sg10_private.invoice_shares s where s.invoice_id=invoice and s.client_id=client and s.workspace_id=space;
  end if;
end $$;

-- Called by the email function (service role) after an invoice was sent; it also makes it visible to the client.
create or replace function public.sg10_mark_invoice_emailed(space uuid, invoice uuid, client text, address text, actor uuid)
returns void language sql volatile security definer set search_path to '' as $$
  insert into sg10_private.invoice_shares(workspace_id,invoice_id,client_id,shared_by,emailed_to,emailed_at)
  values (space,invoice,client,actor,left(address,500),now())
  on conflict (invoice_id,client_id) do update set emailed_to=excluded.emailed_to, emailed_at=excluded.emailed_at;
$$;

-- Zona Clientes: the invoices shared with this company.
create or replace function public.sg10_portal_invoice_files(space uuid, company text, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if company is null or not (sg10_private.has_company(space,company) or (public.sg_is_owner(space) and coalesce(auth.jwt()->>'is_anonymous','false')<>'true')) then raise insufficient_privilege; end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>366 then raise invalid_parameter_value; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'number',coalesce(nullif(i.invoice_data->>'numero',''),i.invoice_number),
      'kind',i.invoice_data->>'tipo','supplier',i.invoice_data->>'proveedor','date',left(i.invoice_data->>'fecha',10),'total',i.invoice_data->'total',
      'file',i.sg10_pdf_hash ~ '^[0-9a-f]{64}$') order by i.invoice_data->>'fecha' desc),'[]'::jsonb)
    from sg10_private.invoice_shares s join public.sg_invoices i on i.id=s.invoice_id and i.workspace_id=s.workspace_id
    where s.workspace_id=space and s.client_id=company and left(i.invoice_data->>'fecha',10) between from_day::text and to_day::text);
end $$;

-- The PDF of one shared invoice, for the download function (checked with the caller's own session).
create or replace function public.sg10_portal_invoice_pdf(space uuid, company text, invoice uuid)
returns text language plpgsql stable security definer set search_path to '' as $$
begin
  if company is null or not (sg10_private.has_company(space,company) or public.sg10_can_use_invoice_folder(space)) then raise insufficient_privilege; end if;
  return (select i.sg10_pdf_hash from sg10_private.invoice_shares s join public.sg_invoices i on i.id=s.invoice_id and i.workspace_id=s.workspace_id
    where s.workspace_id=space and s.client_id=company and s.invoice_id=invoice and i.sg10_pdf_hash ~ '^[0-9a-f]{64}$');
end $$;

revoke all on function public.sg10_can_use_invoice_folder(uuid), public.sg10_client_invoice_folder(uuid,text,date,date),
  public.sg10_share_invoice(uuid,uuid,text,boolean), public.sg10_mark_invoice_emailed(uuid,uuid,text,text,uuid),
  public.sg10_portal_invoice_files(uuid,text,date,date), public.sg10_portal_invoice_pdf(uuid,text,uuid) from public, anon;
grant execute on function public.sg10_can_use_invoice_folder(uuid), public.sg10_client_invoice_folder(uuid,text,date,date),
  public.sg10_share_invoice(uuid,uuid,text,boolean), public.sg10_portal_invoice_files(uuid,text,date,date),
  public.sg10_portal_invoice_pdf(uuid,text,uuid) to authenticated;
revoke all on function public.sg10_mark_invoice_emailed(uuid,uuid,text,text,uuid) from authenticated;
grant execute on function public.sg10_mark_invoice_emailed(uuid,uuid,text,text,uuid) to service_role;
