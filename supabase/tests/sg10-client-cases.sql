-- Run as postgres on a staging database. All fixture writes are rolled back.
begin;
do $$
declare space uuid:=gen_random_uuid(); owner uuid:=gen_random_uuid(); credit uuid:=gen_random_uuid(); cases jsonb; day date:=current_date-1;
begin
  insert into auth.users(id,aud,role,email,is_anonymous) values(owner,'authenticated','authenticated',owner||'@sg10.invalid',false);
  insert into public.sg_workspaces(id,name) values(space,'SG10 prueba incidencias');
  insert into public.sg_members(workspace_id,user_id,role) values(space,owner,'owner');
  insert into public.sg_clients(workspace_id,id,data) values(space,space||'-a','{"name":"Cliente Uno"}');
  insert into public.sg_invoices(id,workspace_id,created_by,customer_name,invoice_data,status,created_at) values
    (credit,space,owner,'',jsonb_build_object('tipo','abono','fecha',day,'cliente','Cliente Uno','numero','A1','proveedor','Puesto','cif_proveedor','B1','total',-5),'pending',now()-interval '1 hour'),
    (gen_random_uuid(),space,owner,'',jsonb_build_object('tipo','abono','fecha',day,'cliente','Cliente Uno','numero','A1','proveedor','Puesto','cif_proveedor','B1','total',-5),'pending',now());
  insert into public.sg10_events(workspace_id,kind,article,target,record_id) values
    (space,'incidencia','RE: Reclamación de calidad - Uvas','facturas','m1'),
    (space,'incidencia','Factura: 1/1000001 del 01/12/2026','facturas','m2'),
    (space,'incidencia','Fwd: FRA CLIENTE REF. 1','facturas','m3');
  begin
    perform public.sg10_client_cases(space,day); raise exception 'sin permiso debía fallar';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
  cases:=public.sg10_client_cases(space,day-10);
  assert jsonb_array_length(cases)=2, cases::text;
  assert cases @> jsonb_build_array(jsonb_build_object('source','abono','ref',credit,'client',space||'-a','resolved',false)), cases::text;
  assert cases @> '[{"source":"correo","ref":"m1","resolved":false}]', cases::text;
  perform public.sg10_set_client_case(space,'correo',array['m1'],null,space||'-a');
  perform public.sg10_set_client_case(space,'correo',array['m1'],true);
  assert public.sg10_client_cases(space,day-10) @> jsonb_build_array(jsonb_build_object('ref','m1','resolved',true,'client',space||'-a'));
  perform public.sg10_set_client_case(space,'correo',array['m1'],null,space||'-a');
  assert public.sg10_client_cases(space,day-10) @> '[{"ref":"m1","resolved":true}]';
  perform public.sg10_set_client_case(space,'correo',array['m1'],false);
  assert public.sg10_client_cases(space,day-10) @> jsonb_build_array(jsonb_build_object('ref','m1','resolved',false,'client',space||'-a'));
  begin
    perform public.sg10_set_client_case(space,'correo',array['no-existe'],true); raise exception 'debía fallar';
  exception when invalid_parameter_value then null; end;
end $$;
rollback;
