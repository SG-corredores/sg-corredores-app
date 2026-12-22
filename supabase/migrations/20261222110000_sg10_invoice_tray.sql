-- Bandeja de facturas por rellenar: every invoice of a period with its client, whether it already has lines by hand,
-- and simple warnings. Also the invoices without a client, and assigning one.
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
        'lines',jsonb_array_length(x.lines),
        'warnings',to_jsonb(array_remove(array[
          case when c.id is null then 'Sin cliente reconocido' end,
          case when x.d->>'tipo'='otro' then 'La IA no la reconoció como factura' end,
          case when jsonb_array_length(x.lines)=0 then 'Sin líneas leídas' end,
          case when (x.d->>'base') ~ '^-?[0-9]+([.][0-9]+)?$' and abs(coalesce((select sum((l->>'importe')::numeric) from jsonb_array_elements(x.lines) l
              where (l->>'importe') ~ '^-?[0-9]+([.][0-9]+)?$'),0)-(x.d->>'base')::numeric)>1 then 'Las líneas no suman la base imponible' end,
          case when exists(select 1 from repeated r where r.num=x.num and r.sup=x.sup) then 'Posible factura repetida' end
        ],null))) order by c.data->>'name', x.d->>'fecha', x.d->>'proveedor'),'[]'::jsonb)
    from docs x left join public.sg_clients c on c.workspace_id=space and c.id=x.client);
end $$;

-- Give an invoice its client (it is remembered for the commissions, the folder and the Zona Clientes).
create or replace function public.sg10_assign_invoice_client(space uuid, invoice uuid, client text)
returns void language plpgsql volatile security definer set search_path to '' as $$
begin
  if not public.sg10_can_use_invoice_folder(space) then raise insufficient_privilege; end if;
  if not exists (select 1 from public.sg_clients c where c.workspace_id=space and c.id=client) then raise invalid_parameter_value using message='Cliente no encontrado'; end if;
  update public.sg_invoices i set invoice_data = i.invoice_data || jsonb_build_object('client_id',client,'cliente_asignado_por',auth.uid())
  where i.workspace_id=space and i.id=invoice;
  if not found then raise invalid_parameter_value using message='Factura no encontrada'; end if;
end $$;

revoke all on function public.sg10_invoice_tray(uuid,date,date), public.sg10_assign_invoice_client(uuid,uuid,text) from public, anon;
grant execute on function public.sg10_invoice_tray(uuid,date,date), public.sg10_assign_invoice_client(uuid,uuid,text) to authenticated;
