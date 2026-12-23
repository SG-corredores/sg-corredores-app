-- Facturas y Facturas de clientes en un solo apartado: the tray also says whether the client already has the invoice.
create or replace function public.sg10_invoice_tray(space uuid, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare lookup jsonb;
begin
  if not public.sg10_can_use_invoice_folder(space) then raise insufficient_privilege; end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>62 then raise invalid_parameter_value; end if;
  lookup := sg10_private.commission_client_lookup_learned(space);
  return (with docs as materialized (
      select i.id, i.invoice_data d, i.invoice_number, i.sg10_pdf_hash,
        coalesce(nullif(i.invoice_data->>'numero',''),i.invoice_number) as num, lower(i.invoice_data->>'proveedor') as sup,
        case when jsonb_typeof(i.invoice_data->'lineas')='array' then i.invoice_data->'lineas' else '[]'::jsonb end as lines,
        sg10_private.commission_client_from_lookup_learned(lookup,i.invoice_data) as client
      from public.sg_invoices i
      where i.workspace_id=space and i.invoice_data->>'tipo' in ('factura','abono','otro') and i.status in ('pending','approved')
        and left(i.invoice_data->>'fecha',10) between from_day::text and to_day::text
    ), repeated as materialized (
      select coalesce(nullif(o.invoice_data->>'numero',''),o.invoice_number) as num, lower(o.invoice_data->>'proveedor') as sup
      from public.sg_invoices o
      where o.workspace_id=space and o.status in ('pending','approved') and left(o.invoice_data->>'fecha',4)>=left((from_day-366)::text,4)
        and coalesce(nullif(o.invoice_data->>'numero',''),o.invoice_number) in (select num from docs where num<>'')
      group by 1,2 having count(*)>1
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'number',x.num,'kind',x.d->>'tipo','supplier',x.d->>'proveedor',
        'date',left(x.d->>'fecha',10),'total',x.d->'total','hash',x.sg10_pdf_hash,'document_client',x.d->>'cliente',
        'client',c.id,'client_name',c.data->>'name','done',exists(select 1 from sg10_private.manual_commissions m where m.invoice_id=x.id),
        'lines',jsonb_array_length(x.lines),'shared',s.invoice_id is not null,'emailed_to',s.emailed_to,'emailed_at',s.emailed_at,
        'warnings',to_jsonb(array_remove(array[
          case when c.id is null then 'Sin cliente reconocido' end,
          case when x.d->>'tipo'='otro' then 'La IA no la reconoció como factura' end,
          case when jsonb_array_length(x.lines)=0 then 'Sin líneas leídas' end,
          case when (x.d->>'base') ~ '^-?[0-9]+([.][0-9]+)?$' and abs(coalesce((select sum((l->>'importe')::numeric) from jsonb_array_elements(x.lines) l
              where (l->>'importe') ~ '^-?[0-9]+([.][0-9]+)?$'),0)-(x.d->>'base')::numeric)>1 then 'Las líneas no suman la base imponible' end,
          case when exists(select 1 from repeated r where r.num=x.num and r.sup=x.sup) then 'Posible factura repetida' end
        ],null))) order by c.data->>'name', x.d->>'fecha', x.d->>'proveedor'),'[]'::jsonb)
    from docs x left join public.sg_clients c on c.workspace_id=space and c.id=x.client
      left join sg10_private.invoice_shares s on s.invoice_id=x.id and s.client_id=c.id);
end $$;

-- Incidencias por cliente: which credit notes and claims are already solved, and the client given by hand to a mail.
-- Only a mark: it changes neither the invoices nor the commissions.
create table if not exists sg10_private.client_cases (
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  source text not null check (source in ('abono','correo')),
  ref text not null check (length(ref) between 1 and 100),
  client_id text,
  resolved_at timestamptz,
  resolved_by uuid,
  primary key (workspace_id,source,ref)
);
alter table sg10_private.client_cases enable row level security;
revoke all on sg10_private.client_cases from public, anon, authenticated;

create or replace function public.sg10_client_cases(space uuid, from_day date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare lookup jsonb;
begin
  if not public.sg10_can_read_mail(space) then raise insufficient_privilege; end if;
  if from_day is null or from_day < current_date-190 then raise invalid_parameter_value; end if;
  lookup := sg10_private.commission_client_lookup_learned(space);
  return (with credits as (
      -- The same credit note can arrive twice; it is one case.
      select distinct on (k) i.id, i.invoice_data d, i.invoice_number, i.sg10_pdf_hash,
        coalesce(sg10_private.commission_invoice_key(i.invoice_data,i.sg10_fiscal_key,i.invoice_number),i.id::text) as k
      from public.sg_invoices i
      where i.workspace_id=space and i.invoice_data->>'tipo'='abono' and i.status in ('pending','approved')
        and left(i.invoice_data->>'fecha',10) >= from_day::text
      order by k, i.created_at, i.id
    ), cases as (
      select 'abono' as source, x.id::text as ref, sg10_private.commission_client_from_lookup_learned(lookup,x.d) as client,
        x.d->>'proveedor' as title, left(x.d->>'fecha',10) as day, x.d->'total' as total,
        coalesce(nullif(x.d->>'numero',''),x.invoice_number) as number, x.sg10_pdf_hash as hash
      from credits x
      union all
      -- Automatic invoice mails that only mention claims in the small print are left out.
      select 'correo', e.record_id, null, max(e.article), (min(e.created_at) at time zone 'Europe/Madrid')::date::text, null, null, null
      from public.sg10_events e
      where e.workspace_id=space and e.kind='incidencia' and e.created_at >= from_day
        and coalesce(e.article,'') !~* '^\s*((re|rv|fw|fwd)\s*:\s*)*(factura|fra|albar[aá]n)\M'
      group by e.record_id
    )
    select coalesce(jsonb_agg(jsonb_build_object('source',c.source,'ref',c.ref,'client',coalesce(k.client_id,c.client),
      'title',c.title,'day',c.day,'total',c.total,'number',c.number,'hash',c.hash,'resolved',k.resolved_at is not null)
      order by c.day desc, c.ref),'[]'::jsonb)
    from cases c left join sg10_private.client_cases k on k.workspace_id=space and k.source=c.source and k.ref=c.ref);
end $$;

create or replace function public.sg10_set_client_case(space uuid, source text, refs text[], resolved boolean default null, client text default null)
returns void language plpgsql volatile security definer set search_path to '' as $$
begin
  if not public.sg10_can_read_mail(space) then raise insufficient_privilege; end if;
  if source not in ('abono','correo') or coalesce(cardinality(refs),0) not between 1 and 50 then raise invalid_parameter_value; end if;
  if client is not null and not exists (select 1 from public.sg_clients c where c.workspace_id=space and c.id=client) then
    raise invalid_parameter_value using message='Cliente no encontrado';
  end if;
  if source='abono' and exists (select 1 from unnest(refs) r where not exists (select 1 from public.sg_invoices i where i.workspace_id=space and i.id::text=r))
    or source='correo' and exists (select 1 from unnest(refs) r where not exists (select 1 from public.sg10_events e where e.workspace_id=space and e.kind='incidencia' and e.record_id=r)) then
    raise invalid_parameter_value using message='Incidencia no encontrada';
  end if;
  insert into sg10_private.client_cases as k (workspace_id,source,ref,client_id,resolved_at,resolved_by)
  select distinct space, sg10_set_client_case.source, r, sg10_set_client_case.client,
    case when sg10_set_client_case.resolved then now() end, case when sg10_set_client_case.resolved then auth.uid() end
  from unnest(refs) r
  on conflict on constraint client_cases_pkey do update set
    client_id=coalesce(excluded.client_id,k.client_id),
    resolved_at=case when sg10_set_client_case.resolved is null then k.resolved_at else excluded.resolved_at end,
    resolved_by=case when sg10_set_client_case.resolved is null then k.resolved_by else excluded.resolved_by end;
end $$;

revoke all on function public.sg10_invoice_tray(uuid,date,date), public.sg10_client_cases(uuid,date),
  public.sg10_set_client_case(uuid,text,text[],boolean,text) from public, anon;
grant execute on function public.sg10_invoice_tray(uuid,date,date), public.sg10_client_cases(uuid,date),
  public.sg10_set_client_case(uuid,text,text[],boolean,text) to authenticated;
