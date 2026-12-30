/* Diseño de prueba. Solo presentación, sin conexión ni escrituras de SG. */
(() => {
  'use strict';
  const space='abcdbeef-08b8-4d42-ac70-07ac691ae59a';
  const pref='sg-ui-esmeralda-v1';
  const body=document.body, app=document.getElementById('app'), content=document.getElementById('content');
  if(!app||!content)return;
  // La elegibilidad depende de la sesión y el rol ya validados por SG, nunca de localStorage.
  const allowed=()=>typeof user!=='undefined'&&Boolean(user?.id&&!user.is_anonymous)&&typeof role!=='undefined'&&role==='owner'&&typeof workspace!=='undefined'&&workspace===space&&app.style.display!=='none'&&app.style.display!=='';
  const source=document.currentScript?.src||new URL('./sg10/esmeralda/owner-theme.js',location.href).href;
  const asset=name=>new URL(name,source).href;
  const opted=()=>{try{return localStorage.getItem(pref+'-'+user.id)!=='off'}catch{return true}};
  const dateLabel=()=>{const text=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'short',timeZone:'Europe/Madrid'}).format(new Date());return text[0].toUpperCase()+text.slice(1)};
  let pending=false,styleReady=false,styleFailed=false,purchaseMode="pending";
  const photoByProduct={naranja:'producto_naranja.webp',kiwi:'producto_kiwi.webp',fresa:'producto_fresa.webp',freson:'producto_fresa.webp',granada:'producto_granada.webp',platano:'producto_platano.webp'};
  const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const actualImage=x=>photoByProduct[normalize(x).replace(/s$/,'')]||null;
  function clean(){
    body.classList.remove('sg-esmeralda-owner');
    purchaseMode='pending';
    content.querySelectorAll('[data-sg-esmeralda-label]').forEach(n=>{n.textContent=n.dataset.sgEsmeraldaLabel;delete n.dataset.sgEsmeraldaLabel});
    content.querySelectorAll('[data-sg-esmeralda-insert]').forEach(n=>n.remove());
    content.querySelectorAll('[data-sg-esmeralda-product]').forEach(n=>{n.removeAttribute('data-sg-esmeralda-product');n.style.removeProperty('--sg-product-image')});
    const logo=app.querySelector('.sg-brand-logo[data-sg-esmeralda-logo]');
    if(logo){logo.src=logo.dataset.sgEsmeraldaLogo;delete logo.dataset.sgEsmeraldaLogo}
  }
  function ensureStyles(){
    if(document.getElementById('sg-esmeralda-style'))return;
    const link=document.createElement('link');link.rel='stylesheet';link.id='sg-esmeralda-style';link.href=asset('owner-theme.css?v=4');
    link.addEventListener('load',()=>{styleReady=true;styleFailed=false;queue()},{once:true});
    link.addEventListener('error',()=>{styleFailed=true;queue()},{once:true});
    document.head.append(link);
  }
  function settingsCard(active){
    if(typeof page==='undefined'||page!=='ajustes')return;
    let card=content.querySelector('[data-sg-esmeralda-setting]');
    if(!card){
      card=document.createElement('section');card.className='card sg-esmeralda-setting';card.dataset.sgEsmeraldaSetting='1';
      card.innerHTML='<h2>Diseño de prueba (solo tú)</h2><p>Esmeralda, mango y oro. Los empleados mantienen el diseño habitual. Puedes recuperar el diseño anterior cuando quieras.</p><button type="button" class="primary" data-sg-esmeralda-switch aria-pressed="false"></button>';
      content.prepend(card);
      card.querySelector('button').addEventListener('click',()=>{
        if(!allowed())return;
        try{localStorage.setItem(pref+'-'+user.id,opted()?'off':'on')}catch{return}
        if(opted()&&styleFailed){document.getElementById('sg-esmeralda-style')?.remove();styleFailed=false;styleReady=false}
        update();
      });
    }
    const b=card.querySelector('button'),label=active?'Volver al diseño anterior':'Activar diseño esmeralda';
    if(b.textContent!==label)b.textContent=label;
    b.setAttribute('aria-pressed',String(active));
    const status=styleFailed&&active?'No se ha podido cargar el tema. Vuelve al diseño anterior y activa de nuevo.':active&&!styleReady?'Cargando recursos del diseño…':'';
    let note=card.querySelector('[data-sg-esmeralda-status]');
    if(!note){note=document.createElement('p');note.dataset.sgEsmeraldaStatus='1';note.setAttribute('role','status');card.append(note)}
    if(note.textContent!==status)note.textContent=status;note.hidden=!status;
  }
  function homeVisual(){
    const grid=content.querySelector(':scope>.sgtiles');
    if(!grid)return;
    const target=grid.querySelector('[data-route="quienpidehoy"]');
    let hero=content.querySelector('[data-sg-esmeralda-home]');
    if(!hero){
      hero=document.createElement('section');hero.dataset.sgEsmeraldaHome='1';hero.dataset.sgEsmeraldaInsert='1';
      hero.innerHTML='<div class="sg-esmeralda-hero"><span>Tu mercado, al día</span><strong></strong><small>Versión de diseño privada</small></div>';
      if(target){
        const b=document.createElement('button');b.type='button';b.className='sg-esmeralda-priority';
        b.innerHTML='<span class="sg-esmeralda-priority-number"></span><span class="sg-esmeralda-priority-copy"><small>PRIORIDAD HOY</small><b>¿Quién pide hoy?</b><span>Líneas pendientes de compra</span></span><span aria-hidden="true" class="sg-esmeralda-go">›</span>';
        b.addEventListener('click',()=>content.querySelector('.sgtile[data-route="quienpidehoy"]')?.click());
        hero.append(b);
      }
      grid.before(hero);
    }
    const label=hero.querySelector('.sg-esmeralda-hero strong'),date=dateLabel();
    if(label.textContent!==date)label.textContent=date;
    const number=hero.querySelector('.sg-esmeralda-priority-number');
    const value=target?.querySelector('strong')?.textContent?.trim()||'';
    if(number&&number.textContent!==value)number.textContent=value;
    if(number)number.hidden=!value;
  }
  function decorateProducts(){
    if(typeof records==='undefined')return;
    // Solo fotos que coincidan con el nombre exacto de la mercancía almacenada.
    for(const row of content.querySelectorAll('#purchaseSheet tr[data-purchase-line]')){
      const button=row.querySelector('button[data-focus="pProduct"]');if(!button)continue;
      const list=row.dataset.kind==='purchase'?records.purchases:records.orders;
      const rec=list?.find(x=>x.id===row.dataset.purchaseLine),image=actualImage(rec?.data?.product);
      if(!image)continue;
      button.dataset.sgEsmeraldaProduct='1';button.style.setProperty('--sg-product-image','url("'+asset(image)+'")');
    }
  }
  // Cuenta líneas, no suma unidades incompatibles, y usa exactamente el criterio de compra pendiente de SG.
  function purchaseProgress(orders,day,client,canSee,remaining){
    const rows=[];
    for(const order of orders){
      const x=order.data||{}, amount=Number(x.boxes);
      if(x.date!==day||(client&&x.clientId!==client)||['Cancelado','Anulado'].includes(x.status)||x.sgNoCarga===true||!Number.isFinite(amount)||amount<=0||!canSee(order.id))continue;
      const left=remaining(order);
      if(!Number.isFinite(left)||left<0)continue;
      rows.push({order,left});
    }
    const waiting=rows.filter(r=>r.left>0), resolved=rows.filter(r=>r.left===0);
    return {waiting,resolved,total:rows.length,percent:rows.length?Math.round(resolved.length/rows.length*100):0};
  }
  const splitLabel=(label)=>label.match(/^(.+?\s+(?:cajas?|pal[eé]t(?:s|es)?|palés?|sacos?|kg|kilos?|unidades?|bultos?|uds?\.?))\s+(.+)$/i);
  function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
  function purchaseVisual(){
    const sheet=content.querySelector('#purchaseSheet');
    if(!sheet){purchaseMode='pending';return}
    const day=typeof sgClientDate==='function'?sgClientDate():null,client=typeof sgSelectedClient==='function'?sgSelectedClient():'';
    const ready=!!day&&typeof records!=='undefined'&&typeof window.sg10QuantityToSource==='function'&&typeof window.sg10CanSeePendingOrder==='function'&&window.sg10PendingAssignmentState?.()?.loaded===true;
    const info=ready?purchaseProgress(records.orders,day,client,window.sg10CanSeePendingOrder,window.sg10QuantityToSource):null;
    let top=sheet.querySelector('[data-sg-esmeralda-buy-top]');
    if(!top){
      top=node('section','sg-esmeralda-buy-top');top.dataset.sgEsmeraldaBuyTop='1';top.dataset.sgEsmeraldaInsert='1';
      top.innerHTML='<div class="sg-esmeralda-buy-heading"><span>SEGUIMIENTO DE COMPRAS</span><strong data-buy-count></strong></div><progress max="100" aria-label="Líneas sin compra pendiente"></progress><p data-buy-explain></p><div class="sg-esmeralda-buy-filters" role="group" aria-label="Vista de compras"><button type="button" data-buy-view="pending">Pendientes</button><button type="button" data-buy-view="all">Todas</button><button type="button" data-buy-view="mine">Mi lista</button></div>';
      sheet.querySelector('h2').after(top);
      top.querySelectorAll('[data-buy-view]').forEach(b=>b.onclick=()=>{
        if(!allowed()||!opted())return;
        if(b.dataset.buyView==='mine'){window.sg10OpenMyPurchaseList?.();return}
        purchaseMode=b.dataset.buyView;purchaseVisual();
      });
    }
    top.querySelector('[data-buy-count]').textContent=info?info.total?info.resolved.length+' de '+info.total+' líneas':'Sin pedidos para esta fecha':'Sincronizando compras…';
    const bar=top.querySelector('progress');if(info&&info.total)bar.value=info.percent;else bar.removeAttribute('value');
    bar.hidden=!!info&&!info.total;
    top.querySelector('[data-buy-explain]').textContent=info?info.total?'Sin compra pendiente · '+info.waiting.length+' por localizar':'No hay líneas de compra en esta selección.':'Esperando el estado de los pedidos y compradores.';
    top.querySelectorAll('[data-buy-view]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.buyView===purchaseMode));b.disabled=b.dataset.buyView==='mine'?!ready||typeof window.sg10OpenMyPurchaseList!=='function':b.dataset.buyView==='all'&&!ready});
    for(const row of sheet.querySelectorAll('tr[data-purchase-line]')){
      const b=row.querySelector('button[data-focus="pProduct"]');if(!b)continue;
      if(!b.hasAttribute('data-sg-esmeralda-label')){
        const label=b.textContent, parts=splitLabel(label);
        if(parts){b.dataset.sgEsmeraldaLabel=label;b.replaceChildren(node('span','sg-esmeralda-qty',parts[1]),document.createTextNode(' '),node('span','sg-esmeralda-product-name',parts[2]));}
      }
      if(!b.parentElement.querySelector('.sg-esmeralda-buy-chip')){
        const chip=node('span','sg-esmeralda-buy-chip pending','Pendiente');chip.dataset.sgEsmeraldaInsert='1';b.after(chip);
      }
    }
    sheet.querySelector('[data-sg-esmeralda-resolved]')?.remove();
    if(purchaseMode!=='all'||!info)return;
    const other=node('section','sg-esmeralda-resolved');other.dataset.sgEsmeraldaResolved='1';other.dataset.sgEsmeraldaInsert='1';
    other.append(node('h3','','Sin compra pendiente'),node('p','muted','Consulta del pedido original. No equivale a mercancía recibida.'));
    for(const {order} of info.resolved){
      const x=order.data, card=node('article','sg-esmeralda-resolved-card');
      const pic=actualImage(x.product);if(pic){const img=node('img');img.src=asset(pic);img.alt='';img.loading='lazy';card.append(img)}
      const copy=node('div','sg-esmeralda-resolved-copy');copy.append(node('b','',[x.product,x.variety].filter(Boolean).join(' ')),node('small','',typeof name==='function'?name(x.clientId):''));card.append(copy);
      const status=node('div','sg-esmeralda-resolved-status');
      const q=typeof qty==='function'?qty(Number(x.boxes)):String(x.boxes);
      const unit=typeof sgUnitLabel==='function'?sgUnitLabel(x,Number(x.boxes)):(x.quantityUnit||'cajas');
      status.append(node('strong','',q+' '+unit),node('span','sg-esmeralda-buy-chip done',['Comprado','Cargado','Preparado','Completado','Entregado'].includes(x.status)?x.status:'Sin pendiente'));
      card.append(status);other.append(card);
    }
    if(!info.resolved.length)other.append(node('p','muted','Todavía no hay líneas sin pendiente.'));
    sheet.append(other);
  }
  function update(){
    pending=false;
    const eligible=allowed(), wanted=eligible&&opted();
    if(wanted)ensureStyles();
    const active=wanted&&styleReady;
    if(!active)clean();
    if(!eligible){content.querySelector('[data-sg-esmeralda-setting]')?.remove();return;}
    settingsCard(wanted);
    if(!active)return;
    body.classList.add('sg-esmeralda-owner');
    const logo=app.querySelector('.sg-brand-logo');
    if(logo&&!logo.dataset.sgEsmeraldaLogo){logo.dataset.sgEsmeraldaLogo=logo.getAttribute('src');logo.src=asset('logo_sg_oro.webp')}
    if(typeof page!=='undefined'&&page==='inicio')homeVisual();
    else content.querySelector('[data-sg-esmeralda-home]')?.remove();
    decorateProducts();
    if(typeof page!=='undefined'&&page==='compras')purchaseVisual();else purchaseMode='pending';
  }
  function queue(){if(pending)return;pending=true;queueMicrotask(update);}
  // Escuchamos únicamente las actualizaciones de pantalla e inicio/cierre de sesión.
  new MutationObserver(queue).observe(app,{attributes:true,attributeFilter:['style']});
  new MutationObserver(queue).observe(content,{childList:true});
  window.addEventListener('sg10-section',queue);
  window.addEventListener('storage',e=>{if(e.key?.startsWith(pref+'-'))queue()});
  queue();
})();
