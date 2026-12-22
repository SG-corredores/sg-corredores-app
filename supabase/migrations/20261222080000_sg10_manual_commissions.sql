-- Comisiones a mano: lines typed from an invoice (bultos, tara, kg, mercancía, asentador, precio, importes, comisión).
create table if not exists sg10_private.manual_commissions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  invoice_id uuid,
  client_id text not null,
  day date not null,
  product text not null check (length(product) between 1 and 120),
  stall text not null default '' check (length(stall) <= 120),
  kg numeric not null check (kg > 0 and kg < 1000000),
  boxes numeric check (boxes is null or (boxes >= 0 and boxes < 1000000)),
  tare numeric check (tare is null or (tare >= 0 and tare < 1000000)),
  price numeric check (price is null or (price >= 0 and price < 100000)),
  net numeric check (net is null or abs(net) < 100000000),
  gross numeric check (gross is null or abs(gross) < 100000000),
  commission numeric check (commission is null or abs(commission) < 1000000),
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists manual_commissions_day on sg10_private.manual_commissions (workspace_id, day);
revoke all on sg10_private.manual_commissions from public, anon, authenticated;

-- Who may write commissions by hand: owner or manager, or an office account allowed for the mail.
create or replace function public.sg10_can_edit_commissions(space uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (coalesce(public.sg10_agu_level(space),'employee') in ('owner','manager')
    or exists (select 1 from sg10_private.mail_readers r join public.sg_members m on m.workspace_id=r.workspace_id and m.user_id=r.user_id
               where r.workspace_id=space and r.user_id=auth.uid()));
$$;

-- Lines of a period; the commission is the one typed by hand, or kg × the client's current rate.
create or replace function public.sg10_manual_commissions(space uuid, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or not public.sg_is_member(space) then raise insufficient_privilege; end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>366 then raise invalid_parameter_value; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'invoice_id',m.invoice_id,'client',m.client_id,'day',m.day,
      'product',m.product,'stall',m.stall,'kg',m.kg,'boxes',m.boxes,'tare',m.tare,'price',m.price,'net',m.net,'gross',m.gross,
      'rate',r.rate,'manual_commission',m.commission is not null,
      'commission',coalesce(m.commission,round(m.kg*r.rate,2))) order by m.day,m.created_at),'[]'::jsonb)
    from sg10_private.manual_commissions m
    join public.sg_clients c on c.workspace_id=m.workspace_id and c.id=m.client_id
    cross join lateral (select sg10_private.commission_rate(c.data, sg10_private.commission_product(m.product)) as rate) r
    where m.workspace_id=space and m.day between from_day and to_day);
end $$;

create or replace function public.sg10_commission_rate_for(space uuid, client text, product text)
returns numeric language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or not public.sg_is_member(space) then raise insufficient_privilege; end if;
  return (select sg10_private.commission_rate(c.data, sg10_private.commission_product(product))
    from public.sg_clients c where c.workspace_id=space and c.id=client);
end $$;

create or replace function public.sg10_add_manual_commission(space uuid, invoice uuid, client text, day date, product text, stall text, kg numeric,
  boxes numeric default null, tare numeric default null, price numeric default null, net numeric default null, gross numeric default null,
  commission numeric default null)
returns uuid language plpgsql volatile security definer set search_path to '' as $$
declare made uuid;
begin
  if not public.sg10_can_edit_commissions(space) then raise insufficient_privilege; end if;
  if not exists (select 1 from public.sg_clients c where c.workspace_id=space and c.id=client) then raise invalid_parameter_value using message='Cliente no encontrado'; end if;
  if invoice is not null and not exists (select 1 from public.sg_invoices i where i.workspace_id=space and i.id=invoice) then raise invalid_parameter_value using message='Factura no encontrada'; end if;
  if day is null or kg is null or kg<=0 or kg>=1000000 or length(trim(coalesce(product,'')))=0 then raise invalid_parameter_value using message='Faltan datos'; end if;
  if (select count(*) from sg10_private.manual_commissions m where m.created_by=auth.uid() and m.created_at>now()-interval '1 hour')>=500 then
    raise insufficient_privilege using message='Demasiadas líneas en una hora'; end if;
  insert into sg10_private.manual_commissions(workspace_id,invoice_id,client_id,day,product,stall,kg,boxes,tare,price,net,gross,commission,created_by)
  values (space,invoice,client,day,left(trim(product),120),left(trim(coalesce(stall,'')),120),round(kg,3),boxes,tare,price,
    round(net,2),round(gross,2),round(commission,2),auth.uid()) returning id into made;
  return made;
end $$;

create or replace function public.sg10_delete_manual_commission(space uuid, line uuid)
returns void language plpgsql volatile security definer set search_path to '' as $$
begin
  if not public.sg10_can_edit_commissions(space) then raise insufficient_privilege; end if;
  delete from sg10_private.manual_commissions m where m.workspace_id=space and m.id=line;
end $$;

revoke all on function public.sg10_can_edit_commissions(uuid), public.sg10_manual_commissions(uuid,date,date),
  public.sg10_commission_rate_for(uuid,text,text),
  public.sg10_add_manual_commission(uuid,uuid,text,date,text,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric),
  public.sg10_delete_manual_commission(uuid,uuid) from public, anon;
grant execute on function public.sg10_can_edit_commissions(uuid), public.sg10_manual_commissions(uuid,date,date),
  public.sg10_commission_rate_for(uuid,text,text),
  public.sg10_add_manual_commission(uuid,uuid,text,date,text,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric),
  public.sg10_delete_manual_commission(uuid,uuid) to authenticated;
