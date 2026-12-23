-- Run as postgres on a staging database. All fixture writes are rolled back.
begin;
do $$
declare space uuid:=gen_random_uuid(); owner uuid:=gen_random_uuid(); report jsonb; day date:='2037-05-20';
  base jsonb; one jsonb:='[{"producto":"Tomate","bultos":5,"kilos_netos":100,"precio":1,"unidad_precio":"kg","importe":100,"importe_con_iva":104}]';
  function_line jsonb:='[{"n":1,"product":"TOMATE","stall":"PUESTO","boxes":9,"tare":0,"kg":300,"price":1,"net":300,"gross":312,"commission":10.5}]';
  com numeric;
begin
  insert into auth.users(id,aud,role,email,is_anonymous) values(owner,'authenticated','authenticated',owner||'@sg10.invalid',false);
  insert into public.sg_workspaces(id,name) values(space,'SG10 prueba hojas');
  insert into public.sg_clients(workspace_id,id,data) values(space,space||'-a','{"name":"Cliente Hoja"}'),(space,space||'-b','{"name":"Cliente Factura"}');
  base:=jsonb_build_object('tipo','factura','fecha',day,'cliente','Cliente Factura','numero','F1','proveedor','Puesto Uno S.L.','cif_proveedor','B12345678','total',104,'lineas',one);
  insert into public.sg_invoices(workspace_id,created_by,customer_name,invoice_data,status,sg10_pdf_hash) values
    (space,owner,'',base,'pending',repeat('1',64)),
    -- The same invoice sent again with the tax ID misread.
    (space,owner,'',base||'{"cif_proveedor":"B12354678"}','pending',repeat('2',64)),
    -- A negative invoice.
    (space,owner,'',base||'{"numero":"F2","total":-104}','pending',repeat('3',64)),
    -- A scan that was already separated.
    (space,owner,'',base||'{"numero":"F3"}','pending',repeat('4',64)),
    (space,owner,'',base||'{"numero":"F4","cliente":"Cliente Hoja"}','pending',repeat('5',64));
  insert into public.sg10_gmail_batches values(space,repeat('4',64),'m',4,now());
  report:=sg10_private.commission_report(space,day,day);
  select (c->>'commission')::numeric into com from jsonb_array_elements(report->'clients') c where c->>'id'=space||'-b';
  if com is distinct from 3.50 then raise exception 'Repetida, abono o escaneo mal contados: % %',com,report; end if;

  insert into public.sg10_purchase_sheets(workspace_id,message_id,client_key,client_id,buyer,day,kg,commission,lines,sent_at) values
    (space,'m1','a',space||'-a','CLIENTE HOJA',day,200,7,jsonb_set(function_line,'{0,commission}','7'),now()-interval '3 hours'),
    (space,'m2','a',space||'-a','CLIENTE HOJA',day,300,10.5,function_line,now()-interval '2 hours'),
    -- Only one corrected page: it does not replace the day.
    (space,'m3','a',space||'-a','CLIENTE HOJA',day,20,0.7,jsonb_set(function_line,'{0,commission}','0.7'),now()),
    (space,'m4','x',null,'DESCONOCIDO',day,20,0.7,function_line,now());
  report:=sg10_private.commission_report(space,day,day);
  select (c->>'commission')::numeric into com from jsonb_array_elements(report->'clients') c where c->>'id'=space||'-a';
  if com is distinct from 10.50 then raise exception 'La hoja no sustituye a las facturas: %',com; end if;
  if not exists(select 1 from jsonb_array_elements(report->'clients') c where c->>'id'=space||'-a' and c->'sheet_days'=jsonb_build_array(day)
    and jsonb_array_length(c->'lines')=1 and c->>'pending_invoices'='0') then raise exception 'Detalle de la hoja incorrecto'; end if;
  select (c->>'commission')::numeric into com from jsonb_array_elements(report->'clients') c where c->>'id'=space||'-b';
  if com is distinct from 3.50 then raise exception 'La hoja de un cliente cambia a otro'; end if;
  if (report->>'sheets_to_review')::integer<>2 then raise exception 'Hojas por revisar: %',report->>'sheets_to_review'; end if;
  if has_table_privilege('anon','public.sg10_purchase_sheets','select') or has_table_privilege('authenticated','public.sg10_purchase_sheets','select') then
    raise exception 'Hojas visibles sin permiso'; end if;
end
$$;
rollback;
