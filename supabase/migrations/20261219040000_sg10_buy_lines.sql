-- Aguacatín apunta puestos y precios de lo pedido. El reparto entre puestos vale también para cajas, sacos y kilos.
create or replace function sg10_private.split_purchase(space uuid,order_id text,request uuid,lines jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare item jsonb; order_data jsonb; amount numeric; kg numeric; boxes numeric; price numeric; used numeric;
  total numeric:=0; idx integer:=0; supplier text; unit text; measure text; places text[]:='{}';
begin
  if auth.uid() is null or not public.sg_is_member(space) then raise insufficient_privilege; end if;
  if request is null or lines is null or jsonb_typeof(lines)<>'array' then raise exception 'Compra inválida'; end if;
  if jsonb_array_length(lines) not between 1 and 12 then raise exception 'Introduce de 1 a 12 puestos'; end if;
  insert into sg10_private.purchase_requests values(space,auth.uid(),request,order_id,lines) on conflict do nothing;
  if not found then
    if not exists(select 1 from sg10_private.purchase_requests p where p.workspace_id=space and p.user_id=auth.uid()
      and p.request_id=request and p.order_id=split_purchase.order_id and p.lines=split_purchase.lines) then
      raise exception 'La referencia de compra ya está en uso';
    end if;
    return 0;
  end if;
  select o.data into order_data from public.sg_orders o where o.workspace_id=space and o.id=order_id for no key update;
  measure:=coalesce(nullif(order_data->>'quantityUnit',''),'cajas');
  if order_data is null or coalesce(order_data->>'status','') in ('Cancelado','Anulado')
    or measure not in ('pales','cajas','sacos','kg') then raise exception 'Selecciona un pedido activo'; end if;
  select coalesce(sum(v.n::numeric),0) into used from public.sg_purchases p
    cross join lateral (select case when measure='pales' then p.data->>'sgBoughtPallets' else p.data->>'boxes' end n) v
    where p.workspace_id=space and p.data->>'orderId'=order_id and coalesce(p.data->>'status','') not in ('Anulado','Cancelado')
      and coalesce(v.n,'') ~ '^[0-9]+([.][0-9]+)?$';
  for item in select value from jsonb_array_elements(lines) loop
    supplier:=btrim(coalesce(item->>'supplier','')); unit:=item->>'priceUnit';
    if supplier='' or length(supplier)>160 or lower(supplier)=any(places) then raise exception 'Cada puesto debe ser distinto'; end if;
    if jsonb_typeof(item->'amount') is distinct from 'number' then raise exception 'Cantidad incorrecta'; end if;
    amount:=(item->>'amount')::numeric; kg:=(item->>'kg')::numeric; boxes:=(item->>'boxes')::numeric;price:=(item->>'price')::numeric;
    if amount<=0 or (measure='pales' and (amount>1000 or mod(amount,0.5)<>0)) or amount>100000 or coalesce(kg,0)<0 or coalesce(boxes,0)<0 or coalesce(price,0)<0
      or coalesce(scale(price),0)>2 or (price is not null and (unit is null or unit not in ('kg','caja','pale'))) then
      raise exception 'Revisa cantidades y precio de %',supplier;
    end if;
    if measure<>'pales' then boxes:=amount; if measure='kg' then kg:=amount; end if; end if;
    places:=array_append(places,lower(supplier)); total:=total+amount; idx:=idx+1;
    insert into public.sg_purchases(workspace_id,id,data) values(space,'reparto:'||auth.uid()||':'||request||':'||idx,
      jsonb_build_object('date',order_data->>'date','clientId',order_data->>'clientId','orderId',order_id,
      'product',order_data->>'product','variety',coalesce(order_data->>'variety',''),'quantityUnit',measure,
      'requestedQuantity',order_data->'boxes','supplier',supplier,'boxes',coalesce(boxes,0),'kg',kg,
      'weightMode','real','kgPerBox',null,'priceCents',case when price is not null then (price*100)::bigint end,
      'price',price,'priceUnit',coalesce(unit,'kg'),'status','Comprado','notes','Compra repartida entre puestos')
      ||case when measure='pales' then jsonb_build_object('sgBoughtPallets',amount) else '{}'::jsonb end);
  end loop;
  if used+total>(order_data->>'boxes')::numeric then raise exception 'El reparto supera lo pendiente del pedido'; end if;
  return idx;
end $$;

-- Varios productos de una vez: o se apunta todo o no se apunta nada. Repetir la misma petición no duplica.
create function public.sg10_buy_lines(space uuid,request uuid,items jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare item jsonb; line public.sg_orders; bought public.sg_purchases; patch jsonb; price numeric; unit text; stall text; done integer:=0;
begin
  if auth.uid() is null or coalesce(public.sg10_agu_level(space),'employee') not in ('owner','manager') then raise insufficient_privilege; end if;
  if request is null or items is null or jsonb_typeof(items)<>'array' then raise exception 'Compra inválida'; end if;
  if jsonb_array_length(items) not between 1 and 30 then raise exception 'Apunta entre 1 y 30 productos de una vez'; end if;
  insert into sg10_private.purchase_requests values(space,auth.uid(),request,'aguacatin',items) on conflict do nothing;
  if not found then
    if not exists(select 1 from sg10_private.purchase_requests p where p.workspace_id=space and p.user_id=auth.uid()
      and p.request_id=request and p.order_id='aguacatin' and p.lines=items) then raise exception 'La referencia de compra ya está en uso'; end if;
    return 0;
  end if;
  for item in select value from jsonb_array_elements(items) order by value->>'order' loop
    select * into line from public.sg_orders o where o.workspace_id=space and o.id=item->>'order' for update;
    if not found or coalesce(line.data->>'status','') in ('Cancelado','Anulado') or line.data->>'sgNoCarga'='true' then raise exception 'Ese pedido ya no está activo'; end if;
    if (item->>'stamp')::timestamptz is distinct from line.updated_at then raise exception 'El pedido de % ha cambiado. Repítelo.',line.data->>'product'; end if;
    if item ? 'split' then
      perform sg10_private.split_purchase(space,line.id,md5(request::text||line.id)::uuid,item->'split');
    else
      price:=(item->>'price')::numeric; unit:=item->>'priceUnit'; stall:=btrim(item->>'supplier');
      if stall='' or length(stall)>160 or (price is null and stall is null) or price<0 or scale(price)>2 or price>1000000
        or (price is not null and (unit is null or unit not in ('kg','caja','pale'))) then raise exception 'Revisa el puesto y el precio de %',line.data->>'product'; end if;
      patch:='{}'::jsonb;
      if price is not null then patch:=jsonb_build_object('price',price,'priceCents',(price*100)::bigint,'priceUnit',unit); end if;
      if item ? 'purchase' then
        select * into bought from public.sg_purchases p where p.workspace_id=space and p.id=item->>'purchase' and p.data->>'orderId'=line.id for update;
        if not found or coalesce(bought.data->>'status','') in ('Cancelado','Anulado') or price is null
          or (item->>'purchaseStamp')::timestamptz is distinct from bought.updated_at then raise exception 'La compra de % ha cambiado. Repítelo.',line.data->>'product'; end if;
        update public.sg_purchases p set data=p.data||patch,updated_by=auth.uid() where p.workspace_id=space and p.id=bought.id;
      else
        if exists(select 1 from public.sg_purchases p where p.workspace_id=space and p.data->>'orderId'=line.id and coalesce(p.data->>'status','') not in ('Cancelado','Anulado')) then
          raise exception '% ya tiene compras apuntadas. Repítelo.',line.data->>'product'; end if;
        if stall is not null then patch:=patch||jsonb_build_object('supplier',stall); end if;
        update public.sg_orders o set data=o.data||patch,updated_by=auth.uid() where o.workspace_id=space and o.id=line.id;
      end if;
    end if;
    done:=done+1;
  end loop;
  return done;
end $$;
revoke all on function public.sg10_buy_lines(uuid,uuid,jsonb) from public,anon;
grant execute on function public.sg10_buy_lines(uuid,uuid,jsonb) to authenticated;
