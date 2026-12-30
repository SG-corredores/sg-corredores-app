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
  let pending=false,styleReady=false,styleFailed=false;
  const photoByProduct={naranja:'producto_naranja.webp',kiwi:'producto_kiwi.webp',fresa:'producto_fresa.webp',freson:'producto_fresa.webp',granada:'producto_granada.webp',platano:'producto_platano.webp'};
  const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const actualImage=x=>photoByProduct[normalize(x).replace(/s$/,'')]||null;
  function clean(){
    body.classList.remove('sg-esmeralda-owner');
    content.querySelectorAll('[data-sg-esmeralda-insert]').forEach(n=>n.remove());
    content.querySelectorAll('[data-sg-esmeralda-product]').forEach(n=>{n.removeAttribute('data-sg-esmeralda-product');n.style.removeProperty('--sg-product-image')});
    const logo=app.querySelector('.sg-brand-logo[data-sg-esmeralda-logo]');
    if(logo){logo.src=logo.dataset.sgEsmeraldaLogo;delete logo.dataset.sgEsmeraldaLogo}
  }
  function ensureStyles(){
    if(document.getElementById('sg-esmeralda-style'))return;
    const link=document.createElement('link');link.rel='stylesheet';link.id='sg-esmeralda-style';link.href=asset('owner-theme.css?v=2');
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
  }
  function queue(){if(pending)return;pending=true;queueMicrotask(update);}
  // Escuchamos únicamente las actualizaciones de pantalla e inicio/cierre de sesión.
  new MutationObserver(queue).observe(app,{attributes:true,attributeFilter:['style']});
  new MutationObserver(queue).observe(content,{childList:true});
  window.addEventListener('sg10-section',queue);
  window.addEventListener('storage',e=>{if(e.key?.startsWith(pref+'-'))queue()});
  queue();
})();
