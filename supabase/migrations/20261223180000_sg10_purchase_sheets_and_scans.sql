-- Comisiones: la hoja «RELACION DE COMPRAS» de la oficina es el total bueno de cada cliente y día; donde no hay hoja, cuentan las facturas.
-- Además: una factura reenviada cuenta una sola vez aunque el CIF del asentador se haya leído mal, las facturas en negativo se tratan
-- como abonos, y los escaneos con muchas facturas se separan en una por factura. No cambia ni borra ninguna factura guardada.

create table if not exists public.sg10_purchase_sheets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  message_id text not null,
  client_key text not null,
  client_id text,
  buyer text not null,
  day date not null,
  kg numeric not null,
  commission numeric not null,
  lines jsonb not null check (jsonb_typeof(lines)='array'),
  file text not null default '',
  sent_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (workspace_id,message_id,client_key,day)
);
create index if not exists sg10_purchase_sheets_day on public.sg10_purchase_sheets(workspace_id,day,client_id);
-- Progress of the scans with several invoices: each page is read once.
create table if not exists public.sg10_gmail_pages (
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  pdf_hash text not null check (pdf_hash ~ '^[a-f0-9]{64}$'),
  page integer not null check (page>=0),
  doc jsonb not null,
  read_at timestamptz not null default now(),
  primary key (workspace_id,pdf_hash,page)
);
create table if not exists public.sg10_gmail_batches (
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  pdf_hash text not null check (pdf_hash ~ '^[a-f0-9]{64}$'),
  message_id text not null,
  pages integer not null,
  done_at timestamptz,
  primary key (workspace_id,pdf_hash)
);
-- Only the importer and the report's own functions use them.
alter table public.sg10_purchase_sheets enable row level security;
alter table public.sg10_gmail_pages enable row level security;
alter table public.sg10_gmail_batches enable row level security;
revoke all on public.sg10_purchase_sheets, public.sg10_gmail_pages, public.sg10_gmail_batches from public, anon, authenticated;
grant select, insert, update, delete on public.sg10_purchase_sheets, public.sg10_gmail_pages, public.sg10_gmail_batches to service_role;

-- The last sheet sent wins («RECT»). One with much less weight is a loose corrected page, not the whole day: it is left for review.
create or replace function sg10_private.current_purchase_sheets(space uuid, from_day date, to_day date)
returns setof public.sg10_purchase_sheets language sql stable set search_path to '' as $$
  select distinct on (s.client_id,s.day) (s.sheet).* from (
    select p as sheet,p.client_id,p.day,p.sent_at,p.kg,max(p.kg) over(partition by p.client_id,p.day) as largest
    from public.sg10_purchase_sheets p
    where p.workspace_id=space and p.client_id is not null and p.day between from_day and to_day
  ) s where s.kg>=s.largest*0.6 order by s.client_id,s.day,s.sent_at desc
$$;
revoke all on function sg10_private.current_purchase_sheets(uuid,date,date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION sg10_private.commission_report(space uuid, from_day date, to_day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with client_lookup as materialized (
    select sg10_private.commission_client_lookup_learned(space) as data
  ), sheets as materialized (
    select s.* from sg10_private.current_purchase_sheets(space,from_day,to_day) s
  ), period_refs as materialized (
    select replace(sg10_private.label(i.invoice_data->>'numero_original'),' ','') as original_number,i.sg10_original_id
    from public.sg_invoices i where i.workspace_id=space and i.invoice_data->>'tipo'='abono'
      and left(i.invoice_data->>'fecha',10) between from_day::text and to_day::text
  ), docs_raw as materialized (
    select i.id,i.sg10_original_id,
      -- A negative «factura» is a credit note: it must never add commission.
      case when i.invoice_data->>'tipo'='factura' and coalesce(sg10_private.number(i.invoice_data->>'total'),
          sg10_private.number(i.invoice_data->>'base'),0)<0
        then jsonb_set(i.invoice_data,'{tipo}','"abono"') else i.invoice_data end as doc,i.invoice_number,i.created_at,i.status,i.approved_at,
      sg10_private.commission_day(i.invoice_data->>'fecha') as day,
      sg10_private.commission_client_from_lookup_learned(l.data,i.invoice_data) as client,
      sg10_private.commission_supplier(i.invoice_data->>'proveedor') as supplier,
      sg10_private.commission_tax(i.invoice_data->>'cif_proveedor') as supplier_tax,
      replace(sg10_private.label(coalesce(nullif(i.invoice_data->>'numero',''),i.invoice_number)),' ','') as number
    from public.sg_invoices i cross join client_lookup l where i.workspace_id=space
      and i.invoice_data->>'tipo' in ('factura','abono') and i.status in ('pending','approved')
      -- A scan already separated into its invoices no longer counts as one invoice itself.
      and not exists(select 1 from public.sg10_gmail_batches b where b.workspace_id=space and b.pdf_hash=i.sg10_pdf_hash and b.done_at is not null)
      and (left(i.invoice_data->>'fecha',10) between from_day::text and to_day::text
        or i.id in (select sg10_original_id from period_refs where sg10_original_id is not null)
        or (i.invoice_data->>'tipo'='factura' and left(i.invoice_data->>'fecha',4) between left((from_day-366)::text,4) and left(to_day::text,4)
          and replace(sg10_private.label(coalesce(nullif(i.invoice_data->>'numero',''),i.invoice_number)),' ','')
            in (select original_number from period_refs where original_number<>'')))
  ), tax_keyed as materialized (
    select r.*, case when r.day is not null and r.number<>'' and (r.supplier_tax<>'' or r.supplier<>'')
      then coalesce(nullif(r.supplier_tax,''),
        min(nullif(r.supplier_tax,'')) over(partition by r.supplier,r.number,r.day),
        r.supplier)||'|'||extract(year from r.day)::text||'|'||(r.doc->>'tipo')||'|'||r.number end as tax_fiscal
    from docs_raw r
  ), same_document as materialized (
    -- The supplier tax ID is sometimes misread when an invoice is sent again. Same supplier, number, day,
    -- kind and total is the same document, whatever the tax ID says.
    select t.*, case when t.tax_fiscal is not null and t.supplier<>'' and sg10_private.number(t.doc->>'total') is not null
      then min(t.tax_fiscal) over(partition by t.supplier,t.number,t.day,t.doc->>'tipo',sg10_private.number(t.doc->>'total'))
      else t.tax_fiscal end as shared_fiscal
    from tax_keyed t
  ), keyed as materialized (
    select d.*, case when d.tax_fiscal is not null
      then min(d.shared_fiscal) over(partition by d.tax_fiscal) end as fiscal
    from same_document d
  ), documents as materialized (
    select distinct on (coalesce(fiscal,id::text)) k.*, k.doc->>'tipo' as kind
    from keyed k order by coalesce(fiscal,id::text),(approved_at is not null) desc,created_at,id
  ), credit_parents as materialized (
    select a.id,
      (select array_agg(f.id) from documents f
        where f.kind='factura' and a.client=f.client
          and ((a.supplier_tax<>'' and a.supplier_tax=f.supplier_tax) or (a.supplier<>'' and a.supplier=f.supplier))
          and f.day<=a.day and f.fiscal is not null and (
            (a.status='approved' and a.approved_at is not null and a.sg10_original_id=f.id) or
            (a.sg10_original_id is null and left(a.day::text,4)=left(f.day::text,4)
              and f.number<>'' and f.number=replace(sg10_private.label(a.doc->>'numero_original'),' ','')))) as originals
    from documents a where a.kind='abono' and a.fiscal is not null and a.day<=to_day
  ), needed as (
    select d.id from documents d where d.day between from_day and to_day
    union
    select p.originals[1] from credit_parents p where cardinality(p.originals)=1
  ), needed_days as materialized (
    select distinct d.day::text as day from documents d join needed n on n.id=d.id where d.kind='factura' and d.day is not null
  ), listed as materialized (
    select 'pedido' as source,o.id,o.data->>'clientId' as client,o.data->>'date' as day,
      sg10_private.commission_supplier(o.data->>'supplier') as supplier,o.data->>'supplier' as supplier_name,
      o.data->>'product' as product,o.data->>'variety' as variety,
      split_part(sg10_private.commission_product(concat_ws(' ',o.data->>'product',nullif(o.data->>'variety',''))),' ',1) as family,
      sg10_private.commission_variety_word(sg10_private.commission_product(concat_ws(' ',o.data->>'product',nullif(o.data->>'variety','')))) as variety_word,
      coalesce(sg10_private.number(o.data->>'sgReceivedQuantity'),sg10_private.number(o.data->>'boxes')) as quantity,
      o.data->>'quantityUnit' as unit,
      (nullif(o.data->>'receivedAt','') is not null) as received
    from public.sg_orders o
    where o.workspace_id=space and coalesce(o.data->>'status','') not in ('Cancelado','Anulado')
      and coalesce(o.data->>'sgNoCarga','')<>'true'
      and (o.data->>'date' between from_day::text and to_day::text or o.data->>'date' in (select day from needed_days))
    union all
    select 'compra',p.id,p.data->>'clientId',p.data->>'date',
      sg10_private.commission_supplier(p.data->>'supplier'),p.data->>'supplier',p.data->>'product',p.data->>'variety',
      split_part(sg10_private.commission_product(concat_ws(' ',p.data->>'product',nullif(p.data->>'variety',''))),' ',1),
      sg10_private.commission_variety_word(sg10_private.commission_product(concat_ws(' ',p.data->>'product',nullif(p.data->>'variety','')))),
      sg10_private.number(p.data->>'boxes'),p.data->>'quantityUnit',
      (p.data->>'status'='Cargado' or nullif(p.data->>'receivedAt','') is not null)
    from public.sg_purchases p
    where p.workspace_id=space and coalesce(p.data->>'status','') not in ('Cancelado','Anulado')
      and (p.data->>'date' between from_day::text and to_day::text or p.data->>'date' in (select day from needed_days))
  ), lines as materialized (
    select d.id as invoice_id,d.day,d.client,d.kind,d.supplier,d.fiscal,d.doc->>'proveedor' as supplier_name,
      coalesce(nullif(d.doc->>'numero',''),d.invoice_number) as invoice_number,
      sg10_private.commission_identity(coalesce(nullif(d.doc->>'destino_comercial',''),d.doc->>'cliente')) as billing_company,
      split_part(l.product_variety,' ',1) as family,sg10_private.commission_variety_word(l.product_variety) as variety_word,l.*
    from documents d join needed a on a.id=d.id cross join lateral sg10_private.commission_lines(d.doc) l
  ), hits as materialized (
    select l.invoice_id,l.n,e.source,e.id as listed_id,e.received
    from lines l join listed e on e.client=l.client and e.day=l.day::text and e.family=l.family and l.family<>''
      and (l.variety_word is null or e.variety_word is null or l.variety_word=e.variety_word)
      and sg10_private.commission_supplier_matches(l.supplier,e.supplier)
    where l.kind='factura' and l.fiscal is not null and l.product<>''
  ), matched_raw as materialized (
    select l.invoice_id,l.n,l.kg as invoice_kg,(count(h.listed_id)>0) as listed,
      sg10_private.commission_weight(c.data,l.product,case when l.boxes>0 then 'cajas' end,l.boxes,0,null) as expected_kg,
      sg10_private.commission_rate(c.data,l.product) as rate,
      coalesce(bool_or(h.received),false) as confirmed
    from lines l left join hits h on h.invoice_id=l.invoice_id and h.n=l.n
      join public.sg_clients c on c.workspace_id=space and c.id=l.client
    where l.kind='factura' and l.fiscal is not null and l.product<>''
    group by l.invoice_id,l.n,l.kg,l.boxes,l.product,l.billing_company,c.data
  ), matched as materialized (
    select m.invoice_id,m.n,m.rate,m.confirmed,m.listed,
      coalesce(nullif(m.invoice_kg,0),m.expected_kg) as verified_kg,
      (m.invoice_kg>0 and m.expected_kg>0 and m.invoice_kg<m.expected_kg*0.5) as doubtful_kg,
      m.expected_kg
    from matched_raw m
  ), unmatched as materialized (
    select l.invoice_id,l.n,l.day,l.client,l.supplier,l.family,l.variety_word from lines l
    where l.kind='factura' and l.product<>'' and l.client is not null and l.day between from_day and to_day
      and not exists(select 1 from hits h where h.invoice_id=l.invoice_id and h.n=l.n)
  ), nearby_orders as materialized (
    select o.data->>'clientId' as client,sg10_private.commission_day(o.data->>'date') as day,
      sg10_private.commission_supplier(o.data->>'supplier') as supplier,
      split_part(sg10_private.commission_product(concat_ws(' ',o.data->>'product',nullif(o.data->>'variety',''))),' ',1) as family,
      sg10_private.commission_variety_word(sg10_private.commission_product(concat_ws(' ',o.data->>'product',nullif(o.data->>'variety','')))) as variety_word
    from public.sg_orders o
    where o.workspace_id=space and o.data->>'date' between (from_day-7)::text and (to_day+7)::text
      and coalesce(o.data->>'status','') not in ('Cancelado','Anulado') and coalesce(o.data->>'sgNoCarga','')<>'true'
      and o.data->>'clientId' in (select client from unmatched)
  ), date_review as (
    select u.invoice_id,u.n,string_agg(distinct to_char(o.day,'DD/MM/YYYY'),', ') as load_days
    from unmatched u join nearby_orders o on o.client=u.client and o.family=u.family and u.family<>''
      and (u.variety_word is null or o.variety_word is null or u.variety_word=o.variety_word)
      and o.day<>u.day and o.day between u.day-7 and u.day+7
      and sg10_private.commission_supplier_matches(u.supplier,o.supplier)
    group by u.invoice_id,u.n
  ), credits_candidates as (
    select a.invoice_id,a.n,f.invoice_id as original,f.n as original_line,o.rate,a.kg,a.net,a.gross,
      o.verified_kg as cap_kg,f.net as cap_net,f.gross as cap_gross,a.day,
      count(*) over(partition by a.invoice_id,a.n) as options
    from lines a join credit_parents d on d.id=a.invoice_id and cardinality(d.originals)=1
      join lines f on f.invoice_id=d.originals[1] and f.product_variety=a.product_variety and a.product_variety<>''
      join matched o on o.invoice_id=f.invoice_id and o.n=f.n
    where a.kind='abono' and o.rate is not null and a.kg>0 and a.net>0 and a.gross>0 and a.kg<=o.verified_kg and a.net<=f.net and a.gross<=f.gross
  ), credit_amounts as (
    select c.*,sum(c.kg) over ordered as used_kg,sum(c.net) over ordered as used_net,sum(c.gross) over ordered as used_gross
    from credits_candidates c where options=1
    window ordered as (partition by original,original_line order by day,invoice_id,n rows unbounded preceding)
  ), credits as materialized (
    select * from credit_amounts where used_kg<=cap_kg and used_net<=cap_net and used_gross<=cap_gross
  ), issued_docs as materialized (
    select l.client,l.day,l.invoice_id,l.kind,l.n,l.item,l.variety,l.supplier_name as supplier,l.invoice_number,
      case when l.kind='abono' then -l.boxes else l.boxes end as boxes,
      l.tare,
      case when l.kind='abono' then -l.kg else l.kg end as invoice_kg,
      case when c.invoice_id is not null then -l.kg when m.verified_kg>0 then m.verified_kg end as kg,
      l.price,l.unit,case when l.kind='abono' then -l.net else l.net end as net,
      case when l.kind='abono' then -l.gross else l.gross end as gross,
      case when c.invoice_id is not null then -l.kg*c.rate when m.verified_kg>0 then m.verified_kg*m.rate end as commission,
      m.confirmed as load_confirmed,
      case when r.invoice_id is not null then 'Fecha distinta: factura '||to_char(l.day,'DD/MM/YYYY')||', pedido '||r.load_days
          ||'. Confirmar si es una modificación o un error'
        when m.doubtful_kg then 'Kilos dudosos: la factura indica '||l.kg||' kg para '||l.boxes||' bultos (equivalencia '
          ||m.expected_kg||' kg). Revisar el PDF'
        when m.invoice_id is not null and not m.listed then 'No figura en la lista de pedidos de ese día' end as review
    from lines l left join matched m on m.invoice_id=l.invoice_id and m.n=l.n
      left join credits c on c.invoice_id=l.invoice_id and c.n=l.n
      left join date_review r on r.invoice_id=l.invoice_id and r.n=l.n
    where l.day between from_day and to_day
  ), issued as materialized (
    -- The office's sheet replaces everything calculated for that client and day. The two are never added together.
    select i.* from issued_docs i where not exists(select 1 from sheets s where s.client_id=i.client and s.day=i.day)
    union all
    select s.client_id,s.day,s.id,'hoja',l.n,l.product,null,l.stall,'',l.boxes,l.tare,l.kg,l.kg,l.price,null,l.net,l.gross,l.commission,true,null
    from sheets s cross join lateral jsonb_to_recordset(s.lines) as l(n bigint,product text,stall text,boxes numeric,tare numeric,
      kg numeric,price numeric,net numeric,gross numeric,commission numeric)
  ), period_docs as materialized (
    select d.id,d.client,d.day,d.kind,
      coalesce(nullif(d.doc->>'numero',''),d.invoice_number) as number,
      d.doc->>'cliente' as document_client, d.doc->>'proveedor' as supplier,
      sg10_private.number(d.doc->>'total') as total,count(i.n) as line_count,
      exists(select 1 from sheets s where s.client_id=d.client and s.day=d.day) or
        (d.fiscal is not null and d.client is not null and count(i.n)>0 and bool_and(i.commission is not null)) as processed
    from documents d left join issued_docs i on i.invoice_id=d.id
    where d.day between from_day and to_day group by d.id,d.client,d.day,d.fiscal,d.doc,d.approved_at,d.kind,d.invoice_number
  ), listed_hit as materialized (
    select distinct h.listed_id from hits h join matched m on m.invoice_id=h.invoice_id and m.n=h.n
  ), pending_purchases as (
    select e.client,e.day,e.id from listed e
    where e.source='compra' and e.day between from_day::text and to_day::text
      and not exists(select 1 from sheets s where s.client_id=e.client and s.day::text=e.day)
      and not exists(select 1 from listed_hit x where x.listed_id=e.id)
  ), pending_orders as (
    select e.client,e.day,e.id from listed e
    where e.source='pedido' and e.day between from_day::text and to_day::text
      and not exists(select 1 from sheets s where s.client_id=e.client and s.day::text=e.day)
      and not exists(select 1 from listed_hit x where x.listed_id=e.id)
  ), day_orders as materialized (
    select o.data->>'clientId' as client, o.data->>'product' as product, o.data->>'variety' as variety,
      coalesce(sg10_private.number(o.data->>'sgReceivedQuantity'),sg10_private.number(o.data->>'boxes')) as quantity,o.data->>'quantityUnit' as unit,
      o.data->>'supplier' as supplier,
      case when o.data->>'status' in ('Cancelado','Anulado') or coalesce(o.data->>'sgNoCarga','')='true' then 'Anulado o sin carga'
        when exists(select 1 from listed_hit x where x.listed_id=o.id) then 'Facturado'
        else 'Sin factura todavía' end as status
    from public.sg_orders o
    where from_day=to_day and o.workspace_id=space and o.data->>'date'=from_day::text
  ), day_purchases as materialized (
    select b.data->>'clientId' as client,b.data->>'product' as product,b.data->>'variety' as variety,b.data->>'supplier' as supplier,
      sg10_private.number(b.data->>'boxes') as quantity,b.data->>'quantityUnit' as unit,
      case when b.data->>'status' in ('Cancelado','Anulado') then 'Anulada'
        when exists(select 1 from listed_hit x where x.listed_id=b.id) then 'Facturada'
        else 'Sin factura todavía' end as status
    from public.sg_purchases b
    where from_day=to_day and b.workspace_id=space and b.data->>'date'=from_day::text
  ), relevant as (
    select i.client from period_docs i where i.client is not null
    union select o.client from pending_orders o
    union select p.client from pending_purchases p
    union select s.client_id from sheets s
    union select c.id from public.sg_clients c where from_day=to_day and c.workspace_id=space
  ), groups as (
    select c.id,c.data->>'name' as name,
      case when from_day=to_day then
        exists(select 1 from day_orders o where o.client=c.id)
        or exists(select 1 from day_purchases p where p.client=c.id)
        or exists(select 1 from period_docs d where d.client=c.id)
        or exists(select 1 from sheets s where s.client_id=c.id)
      else true end as active,
      (select coalesce(jsonb_agg(to_jsonb(o)-'client' order by o.product,o.variety),'[]'::jsonb)
        from day_orders o where o.client=c.id) as orders,
      (select coalesce(jsonb_agg(to_jsonb(p)-'client' order by p.supplier,p.product,p.variety),'[]'::jsonb)
        from day_purchases p where p.client=c.id) as purchases,
      (select coalesce(jsonb_agg(to_jsonb(d)-'client'-'id' order by d.supplier,d.number,d.id),'[]'::jsonb)
        from period_docs d where from_day=to_day and d.client=c.id) as documents,
      (select coalesce(jsonb_agg(s.day order by s.day),'[]'::jsonb) from sheets s where s.client_id=c.id) as sheet_days,
      (select count(*) from period_docs f where f.client=c.id and f.processed is not true) as pending_invoices,
      (select count(*) from period_docs f where f.client=c.id and f.processed is true) as processed_invoices,
      (select count(*) from pending_orders o where o.client=c.id) as pending_orders,
      (select count(*) from pending_purchases p where p.client=c.id) as pending_purchases,
      (select count(*) from issued i where i.client=c.id and i.review is not null) as date_reviews,
      (select coalesce(sum(i.kg),0) from issued i where i.client=c.id and i.commission is not null and i.review is null) as kg_en_lista,
      (select coalesce(sum(i.kg),0) from issued i where i.client=c.id and i.commission is not null) as kg,
      (select coalesce(sum(i.kg),0) from issued i where i.client=c.id and i.kg is not null and i.commission is null) as kg_sin_tarifa,
      (select coalesce(sum(i.net),0) from issued i where i.client=c.id and i.commission is not null) as net,
      (select coalesce(sum(i.gross),0) from issued i where i.client=c.id and i.commission is not null) as gross,
      (select coalesce(round(sum(i.commission),2),0) from issued i where i.client=c.id) as commission,
      (select coalesce(jsonb_agg(to_jsonb(i)-'client' order by i.supplier,i.day,i.invoice_number,i.n),'[]'::jsonb)
        from issued i where i.client=c.id) as lines
    from relevant r join public.sg_clients c on c.workspace_id=space and c.id=r.client
  )
  select jsonb_build_object(
    'clients',(select coalesce(jsonb_agg(to_jsonb(g) order by g.name),'[]'::jsonb) from groups g),
    'processed',(select count(*) from period_docs p where p.processed is true),
    'pending',(select count(*) from period_docs p where p.processed is not true),
    'unassigned',(select count(*) from period_docs p where p.client is null),
    'duplicates',(select count(*) from keyed k where k.day between from_day and to_day)
      -(select count(*) from documents d where d.day between from_day and to_day),
    'unassigned_documents',(select coalesce(jsonb_agg((to_jsonb(d)-'client'-'id')||jsonb_build_object('lines',
        (select coalesce(jsonb_agg(to_jsonb(i)-'client' order by i.n),'[]'::jsonb) from issued i where i.invoice_id=d.id))
      order by d.document_client,d.supplier,d.number,d.id),'[]'::jsonb)
      from period_docs d where from_day=to_day and d.client is null),
    'sheets_to_review',(select count(*) from public.sg10_purchase_sheets p where p.workspace_id=space and p.day between from_day and to_day
      and (p.client_id is null or not exists(select 1 from sheets s where s.client_id=p.client_id and s.day=p.day and s.sent_at>=p.sent_at))),
    'undated',(select count(*) from public.sg_invoices u where u.workspace_id=space and u.invoice_data->>'tipo' in ('factura','abono')
      and u.status in ('pending','approved') and sg10_private.commission_day(u.invoice_data->>'fecha') is null
      and u.created_at::date between from_day-1 and to_day+1),
    'unread',(select count(*) from public.sg10_gmail_pending p where p.workspace_id=space and p.received_day between from_day and to_day),
    'last_import',(select max(processed_at) from public.sg10_gmail_messages m where m.workspace_id=space)
  )
$function$;
