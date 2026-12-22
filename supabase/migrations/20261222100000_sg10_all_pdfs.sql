-- Todos los PDF: documents the AI does not see as invoices are kept as «otro».
-- They raise no invoice notices, and they appear in Facturas de clientes and in Comisiones a mano.
create or replace function sg10_private.invoice_event()
 returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.invoice_data->>'tipo' = 'otro' then return new; end if;
  -- Alert on newly issued documents. Older documents remain visible in invoice review.
  if sg10_private.commission_day(new.invoice_data->>'fecha') >= (now() at time zone 'Europe/Madrid')::date-1 then
    insert into public.sg10_events(workspace_id,client_id,kind,client_name,article,actor,target,record_id)
    select new.workspace_id,sg10_private.commission_client(new.workspace_id,new.invoice_data),f.kind,
      new.customer_name,f.article,auth.uid(),'facturas',new.id::text
    from sg10_private.invoice_review_findings(new.workspace_id,new.invoice_data) f
    where not exists(
      select 1 from public.sg_invoices i where i.workspace_id=new.workspace_id and i.id<>new.id
      and sg10_private.commission_invoice_key(i.invoice_data,i.sg10_fiscal_key,i.invoice_number)=
        sg10_private.commission_invoice_key(new.invoice_data,new.sg10_fiscal_key,new.invoice_number)
    );
  end if;
  return new;
end
$function$;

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
    where i.workspace_id=space and i.invoice_data->>'tipo' in ('factura','abono','otro') and i.status in ('pending','approved')
      and left(i.invoice_data->>'fecha',10) between from_day::text and to_day::text
      and sg10_private.commission_client_from_lookup_learned(lookup,i.invoice_data)=client);
end $$;

-- Import every minute instead of every 3, so mornings with many invoices do not fall behind.
select cron.alter_job((select jobid from cron.job where jobname='sg10-gmail-import'), schedule := '* * * * *');
