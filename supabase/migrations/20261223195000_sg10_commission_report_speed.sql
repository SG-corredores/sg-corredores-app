-- Comisiones: a whole month took 12-14 s and the app gives up at 8 s. The same report, with the same numbers, in about 4 s:
-- every text is normalised once (not once per line), the invoice lines are read all together, and lists are matched with hashes.
do $do$
declare q text; e record;
begin
  select prosrc into q from pg_proc where oid='sg10_private.commission_report(uuid,date,date)'::regprocedure;
  if position('line_facts' in q)>0 then return; end if;
  for e in select * from (values
(1,$a$cross join lateral sg10_private.commission_lines(d.doc) l$a$,$b$join line_facts l on l.doc_id=d.id$b$),
(2,$a$  ), lines as materialized ($a$,$b$  ), line_source as materialized (
    select d.id as doc_id,e.value as x,e.ordinality as n,sg10_private.number(d.doc->>'base') as doc_base,sg10_private.number(d.doc->>'total') as doc_total,
      count(*) over(partition by d.id) as size
    from documents d join needed a on a.id=d.id cross join lateral
      jsonb_array_elements(case when jsonb_typeof(d.doc->'lineas')='array' then d.doc->'lineas' else '[]'::jsonb end) with ordinality e
  ), line_names as materialized (
    select t.name,sg10_private.commission_product(t.name) as norm from (
      select coalesce(x->>'producto','') as name from line_source
      union select concat_ws(' ',x->>'producto',nullif(x->>'variedad','')) from line_source) t
  ), line_parsed as materialized (
    select s.doc_id,s.n,s.x->>'producto' as item,s.x->>'variedad' as variety,
      abs(sg10_private.number(coalesce(s.x->>'bultos',s.x->>'cajas'))) as boxes,
      abs(sg10_private.number(s.x->>'tara')) as tare,
      abs(sg10_private.number(s.x->>'kilos_netos')) as kg,
      abs(sg10_private.number(s.x->>'precio')) as price,coalesce(s.x->>'unidad_precio',s.x->>'priceUnit') as explicit,
      abs(coalesce(sg10_private.number(s.x->>'importe'),case when s.size=1 then s.doc_base end)) as net,
      abs(coalesce(sg10_private.number(s.x->>'importe_con_iva'),sg10_private.number(s.x->>'total'),case when s.size=1 then s.doc_total end)) as gross,
      sg10_private.number(s.x->>'iva_porcentaje') as vat
    from line_source s
  ), line_facts as materialized (
    -- The same reading as sg10_private.commission_lines, for all the invoices at once: one by one it took most of the time.
    select p.doc_id,p.n,p.item,p.variety,item_name.norm as product,full_name.norm as product_variety,p.boxes,p.tare,p.kg,p.price,
      sg10_private.commission_line_unit(p.explicit,p.price,p.kg,p.boxes,p.net) as unit,p.net,
      coalesce(p.gross,case when p.vat between 0 and 100 then round(p.net*(1+p.vat/100),2) end) as gross
    from line_parsed p join line_names item_name on item_name.name=coalesce(p.item,'')
      join line_names full_name on full_name.name=concat_ws(' ',p.item,nullif(p.variety,''))
  ), lines as materialized ($b$),
(3,$a$  ), listed as materialized ($a$,$b$  ), wanted_orders as materialized (
    select o.id,o.data,concat_ws(' ',o.data->>'product',nullif(o.data->>'variety','')) as full_name from public.sg_orders o
    where o.workspace_id=space and (o.data->>'date' between (from_day-7)::text and (to_day+7)::text or o.data->>'date' in (select day from needed_days))
      and coalesce(o.data->>'status','') not in ('Cancelado','Anulado') and coalesce(o.data->>'sgNoCarga','')<>'true'
  ), order_names as materialized (
    select t.full_name,sg10_private.commission_product(t.full_name) as norm from (select distinct full_name from wanted_orders) t
  ), order_suppliers as materialized (
    select t.name,sg10_private.commission_supplier(t.name) as norm from (select distinct coalesce(data->>'supplier','') as name from wanted_orders) t
  ), listed as materialized ($b$),
(4,$a$sg10_private.commission_supplier(o.data->>'supplier')$a$,$b$order_supplier.norm$b$),
(5,$a$sg10_private.commission_product(concat_ws(' ',o.data->>'product',nullif(o.data->>'variety','')))$a$,$b$order_name.norm$b$),
(6,$a$    from public.sg_orders o
    where o.workspace_id=space and coalesce(o.data->>'status','') not in ('Cancelado','Anulado')
      and coalesce(o.data->>'sgNoCarga','')<>'true'
      and (o.data->>'date'$a$,$b$    from wanted_orders o join order_names order_name using (full_name)
      join order_suppliers order_supplier on order_supplier.name=coalesce(o.data->>'supplier','')
    where (o.data->>'date'$b$),
(7,$a$    from public.sg_orders o
    where o.workspace_id=space and o.data->>'date' between (from_day-7)$a$,$b$    from wanted_orders o join order_names order_name using (full_name)
      join order_suppliers order_supplier on order_supplier.name=coalesce(o.data->>'supplier','')
    where o.data->>'date' between (from_day-7)$b$),
(8,$a$as total,count(i.n) as line_count,$a$,$b$as total,coalesce(i.line_count,0) as line_count,$b$),
(9,$a$count(i.n)>0 and bool_and(i.commission is not null)) as processed
    from documents d left join issued_docs i on i.invoice_id=d.id
    where d.day between from_day and to_day group by d.id,d.client,d.day,d.fiscal,d.doc,d.approved_at,d.kind,d.invoice_number$a$,$b$i.line_count>0 and i.complete) as processed
    from documents d left join (select x.invoice_id,count(x.n) as line_count,bool_and(x.commission is not null) as complete
      from issued_docs x group by x.invoice_id) i on i.invoice_id=d.id
    where d.day between from_day and to_day$b$)) v(n,old,new) order by n
  loop
    if position(e.old in q)=0 then raise exception 'commission_report has changed: step % does not apply',e.n; end if;
    q:=replace(q,e.old,e.new);
  end loop;
  execute 'create or replace function sg10_private.commission_report(space uuid, from_day date, to_day date) returns jsonb language sql stable set search_path to '''' set enable_nestloop to off as '||quote_literal(q);
end $do$;

-- PostgREST applies this limit to the call itself: a slow moment no longer leaves the screen without its numbers.
alter function public.sg10_commission_report(uuid,date,date) set statement_timeout to '25s';
