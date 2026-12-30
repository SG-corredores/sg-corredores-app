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
    // Los nombres se normalizan para reconocer plurales, variedades, marcas y errores habituales.
    // Las categorías ambiguas conservan una imagen genérica de mercancía, nunca una especie equivocada.
    const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const photoRules=[
      ['raros',0,/\b(names?|ñame)\b/],
      ['raros',1,/\b(niscalos?|robellones?|rovellons?)\b/],
      ['raros',2,/\brambutanes?\b|\brambutan\b/],
      ['raros',3,/\b(shimeji|shimenyi|shimnyi|shimenji)\b/],
      ['raros',4,/\bchayotes?\b/],
      ['raros',5,/\b(mangostan(?:es)?|mamgostan)\b/],
      ['raros',6,/\b(lulo|naranjilla)\b/],
      ['raros',7,/\b(mamey|zapote)\b/],
      ['raros',8,/\bpomarosas?\b/],
      ['raros',9,/\byacon\b/],
      ['raros',10,/\b(topinambur|topinbur|topinambour)\b/],
      ['raros',11,/\b(jack fruit|jackfruit|jacka|jaca)\b/],
      ['raros',12,/\bkiwanos?\b/],
      ['raros',13,/\btamarindos?\b/],
      ['raros',14,/\b(trufas?|truffas?)\b/],
      ['raros',15,/\benoki\b/],
      ['raros',16,/\b(orejones?|orejines)\b/],
      ['raros',17,/\bpecanas?\b/],
      ['raros',18,/\bmacadamias?\b/],
      ['raros',19,/\beneldo\b/],
      ['raros',20,/\bestragon\b/],
      ['raros',21,/\bsalvia\b/],
      ['raros',22,/\boregano\b/],
      ['raros',23,/\blaurel\b/],
      ['raros',24,/\bsalicornia\b/],
      ['raros',25,/\bperifollo\b/],
      ['raros',26,/\bborrajas?\b/],
      ['raros',27,/\bgarbanzos?\b/],
      ['raros',28,/\b(jalapenos?|jalapeno|rocoto)\b/],
      ['raros',29,/\b(noras?|choriceros?)\b/],
      ['raros',30,/\b(romanas?|lechuga romana)\b/],
      ['raros',31,/\bachicorias?\b/],
      ['raros',32,/\b(melon(?:es)?).*\b(piel de sapo|victoria)\b/],
      ['raros',35,/\bmini zanahorias?\b/],
      ['verduras',2,/\b(icebeberg|iceber)\b/],
      ['verduras',23,/\b(brecol|broccoli|brocli|broculi)\b/],
      ['verduras',20,/\bcanigos\b/],
      ['exoticos',14,/\b(colchina|pack choi)\b/],
      ['exoticos',17,/\b(mesclum|micromezclun|micamezclum|compestre|mezcla)\b/],
      ['verduras',21,/\b(batavias?|lechuga viva)\b/],
      ['single','fresa',/\b(feson|feesas|fesas|fresa2)\b/],
      ['frutas',29,/\bfranbuesas?\b/],
      ['frutas',7,/\b(agacates|aguates|sgucates)\b/],
      ['frutas',0,/\b(iakis|kakais|persomont)\b/],
      ['frutas',25,/\b(anonas?|chiomoyas|chirimoya10)\b/],
      ['frutas',10,/\bclementines?\b/],
      ['frutas',20,/\b(datil1k|datiles5)\b/],
      ['frutas',14,/\b(comicio|decana)\b/],
      ['frutas',27,/\b(phisiis|physaly|pihisais|pisaly)\b/],
      ['frutas',26,/\bpithaya\b/],
      ['frutas',19,/\b(papayo|papayon)\b/],
      ['frutas',33,/\bmenbrillos?\b/],
      ['single','platano',/\b(bananitos?|1banana|patanos|plantanos?|platanitos?)\b/],
      ['single','kiwi',/\bzespriii\b/],
      ['verduras',35,/\b(navos|nobos)\b/],
      ['verduras',0,/\b(porros|carsolt)\b/],
      ['verduras',25,/\b(zanahoria5kilos|zaanahoria)\b/],
      ['verduras',6,/\b(morron verde|italiano verde)\b/],
      ['verduras',5,/\b(p rojos|italiano rojo)\b/],
      ['varios',9,/\b(gindillas?|picante verde)\b/],
      ['verduras',1,/\b(jueias|judiones)\b/],
      ['exoticos',12,/\bbrucelas\b/],
      ['exoticos',11,/\bromanesku\b/],
      ['exoticos',31,/\bnuezes\b/],
      ['exoticos',35,/\bkarambola\b/],
      ['verduras',19,/\bruckula\b/],
      ['varios',12,/\bkurkuma\b/],
      ['varios',6,/\b(guisates|microguisante)\b/],
      ['varios',23,/\bpetalos\b/],
      ['varios',30,/\balmendruco\b/],
      ['varios',20,/\bkiwis?\b.*\b(gold|glod|oro|amarill[aos]+|dori)\b|\b(kiwi oro|zespri gold)\b/],
      ['single','kiwi',/\b(kiwis?|zespris?)\b/],
      ['verduras',8,/\b(pimientos?|lhamulhos?|lamuyos?|ptos?)\b.*\bnaranj[ao]s?\b/],
      ['verduras',7,/\b(pimientos?|lhamulhos?|lamuyos?|ptos?)\b.*\bamarill[ao]s?\b/],
      ['varios',18,/\b(cherrys?|cherry|cherris?|tomates?)\b.*\bamarill[ao]s?\b/],
      ['varios',17,/\b(kumato[s]?|cumato[s]?|tomate azul)\b/],
      ['verduras',32,/\b(cherry|cherrys|cherris|cherrie|cherryes)\b/],
      ['verduras',31,/\b(tomates?|raf|umami)\b/],
      ['verduras',16,/\b(padron|padrones)\b/],
      ['varios',8,/\b(guindillas?|chiles?|ajies?|habaneros?)\b.*\broj[oa]s?\b/],
      ['varios',9,/\b(guindillas?|chiles?|ajies?|habaneros?)\b/],
      ['verduras',6,/\b(pimientos?|lhamulhos?|lamuyos?|ptos?|california)\b.*\bverdes?\b/],
      ['verduras',5,/\b(pimientos?|lhamulhos?|lamuyos?|ptos?|california|ajidulce)\b/],
      ['frutas',3,/\b(uvas?|uvass?)\b.*\b(negra[s]?|black|autumn royal)\b/],
      ['frutas',2,/\b(uvas?|uvass?)\b.*\b(roja[s]?|red|globe|crimson)\b|\bred globe\b/],
      ['frutas',1,/\b(uvas?|uvass?|aledo)\b/],
      ['frutas',0,/\b(kakis?|kakis?|caquis?|persimons?|persimont|persimo|persimon|kaki|kakys?)\b/],
      ['frutas',4,/\b(cerezas?|cerejas?|picotas?)\b/],
      ['single','fresa',/\b(fresas?|freson(?:es)?)\b/],
      ['frutas',34,/\b(machos?|platano macho|guineos?)\b.*\bverdes?\b/],
      ['frutas',35,/\b(machos?|platano macho|guineos?)\b.*\bmadur[oa]s?\b/],
      ['frutas',34,/\b(machos?|platano macho|guineos?)\b/],
      ['single','platano',/\b(platanos?|bananas?)\b/],
      ['frutas',5,/\b(mangos?)\b/],
      ['frutas',6,/\b(pinas?)\b/],
      ['frutas',7,/\b(aguacates?|agucates?|avocados?|marielita)\b/],
      ['frutas',8,/\b(limones?|limon|limones)\b/],
      ['frutas',9,/\blimas?\b/],
      ['frutas',10,/\b(mandarinas?|clementinas?|clemenules|nadorcott|chupis|satsumas?)\b/],
      ['varios',19,/\bnaranjas?\b.*\b(sanguin[ae]as?|sanguin[ae]os?|sanguinelli|sanguina[s]?)\b/],
      ['single','naranja',/\bnaranjas?\b/],
      ['frutas',11,/\b(granny(?: smith)?|manzanas? verdes?)\b/],
      ['frutas',12,/\b(golden|marlene|reineta[s]?|chantecler)\b/],
      ['frutas',13,/\b(manzanas?|ambrosia|pink lady|kanzi|kanci|kancy|fuji|royal gala|envy|kissabel|red chief|starking)\b/],
      ['frutas',14,/\b(peras?|conferencias?|conferencia|ercolinas?|erculin[ao]s?|limoneras?|blanquillas?)\b/],
      ['frutas',15,/\bciruelas?\b/],
      ['frutas',17,/\b(cantalup[eos]*|charentais)\b/],
      ['frutas',16,/\b(melon(?:es)?|galia)\b/],
      ['frutas',18,/\bsandias?\b/],
      ['frutas',19,/\b(papayas?|papayon(?:es)?)\b/],
      ['frutas',20,/\b(datil(?:es)?|medjoul|medjool)\b/],
      ['varios',2,/\b(chumbos?|higo chumbo|higos chumbos)\b/],
      ['frutas',21,/\b(higos?|brevas?)\b/],
      ['frutas',22,/\b(lichis?|litchis?|lichees?)\b/],
      ['frutas',23,/\b(maracuya|fruta de la pasion|pasion)\b/],
      ['frutas',24,/\bgranadillas?\b/],
      ['single','granada',/\bgranadas?\b/],
      ['frutas',25,/\bchirimoyas?\b/],
      ['exoticos',34,/\b(pitayas?|pitahayas?)\b.*\bamarill[oa]s?\b/],
      ['frutas',26,/\b(pitayas?|pitahayas?|dragon fruit)\b/],
      ['frutas',27,/\b(physalis|fisalis|uchuvas?)\b/],
      ['frutas',28,/\barandan[oa]s?\b/],
      ['frutas',29,/\bframbuesas?\b/],
      ['frutas',30,/\bmoras?\b/],
      ['frutas',31,/\bgrosellas?\b/],
      ['frutas',32,/\bcocos?\b/],
      ['frutas',33,/\bmembrillos?\b/],
      ['exoticos',35,/\bcarambolas?\b/],
      ['varios',0,/\bguayabas?\b/],
      ['varios',1,/\bguanabanas?\b/],
      ['varios',3,/\bnectarinas?\b/],
      ['varios',4,/\b(melocotones?|melocoton|paraguayos?|platerinas?)\b/],
      ['varios',5,/\balbaricoques?\b/],
      ['varios',33,/\b(pomelos?|toronjas?)\b/],
      ['verduras',0,/\b(puerros?|calsots?|calcots?)\b/],
      ['verduras',1,/\b(judias?|judia|bobi|helda)\b/],
      ['verduras',2,/\b(iceberg|iceber|icebergs)\b/],
      ['verduras',3,/\bespinacas?\b/],
      ['verduras',4,/\b(okras?|ocras?)\b/],
      ['varios',13,/\b(celeri|apionabo|bulbo de apio)\b/],
      ['verduras',9,/\bapios?\b/],
      ['verduras',18,/\b(cebollinos?|cibulet|chives)\b/],
      ['verduras',12,/\bcebolletas?\b/],
      ['varios',14,/\b(chalotas?|charlotas?)\b/],
      ['verduras',11,/\bcebollas?\b.*\b(moradas?|rojas?)\b/],
      ['verduras',10,/\bcebollas?\b/],
      ['verduras',13,/\bajos?\b/],
      ['verduras',14,/\bjengibres?\b/],
      ['verduras',15,/\balcachofas?\b/],
      ['verduras',17,/\bperejil\b/],
      ['verduras',19,/\bruculas?\b/],
      ['verduras',20,/\bcanonigos?\b/],
      ['varios',35,/\b(hoja de roble|achicoria roja|lechuga roja)\b/],
      ['exoticos',17,/\b(mezclum|mezclums|mesclun|micromezclum|campestres?|ensaladas?|baby mix)\b/],
      ['verduras',21,/\b(lechugas?|cogollos?|corazones|romanas?|achicorias?)\b/],
      ['varios',15,/\bcoliflor(?:es)?\b.*\b(morada[s]?|violeta[s]?|purpura[s]?)\b/],
      ['verduras',22,/\bcoliflor(?:es)?\b/],
      ['exoticos',11,/\b(romanesco|romanescu)\b/],
      ['varios',26,/\b(bimi|brocolini|broccolini)\b/],
      ['verduras',23,/\bbrocolis?\b/],
      ['verduras',24,/\bremolachas?\b/],
      ['verduras',25,/\bzanahorias?\b/],
      ['verduras',27,/\b(esparragos?|esparrago)\b.*\bblancos?\b/],
      ['verduras',26,/\b(esparragos?|esparrago|trigueros?)\b/],
      ['verduras',28,/\bpepinos?\b/],
      ['verduras',29,/\bcalabacin(?:es)?\b/],
      ['varios',16,/\bberenjenas?\b.*\bchinas?\b/],
      ['verduras',30,/\bberenjenas?\b/],
      ['verduras',33,/\b(patatas?|patatin|primor|agria|guarnicion)\b/],
      ['verduras',34,/\b(batatas?|boniatos?)\b/],
      ['verduras',35,/\bnabos?\b/],
      ['exoticos',0,/\b(eddo|eddos|edo|edos|taro|malanga)\b/],
      ['exoticos',1,/\byucas?\b/],
      ['exoticos',2,/\b(chirivias?|parsenips?|parsnips?)\b/],
      ['exoticos',4,/\bhinojos?\b/],
      ['exoticos',5,/\bmini maiz\b|\bmaiz mini\b/],
      ['varios',10,/\b(maiz|mazorcas?)\b/],
      ['exoticos',6,/\b(rabanos?|rabanitos?)\b/],
      ['exoticos',8,/\b(endibias?|endivias?)\b.*\b(morad[oa]s?|rojas?)\b/],
      ['exoticos',7,/\b(endibias?|endivias?)\b/],
      ['exoticos',9,/\bescarolas?\b/],
      ['exoticos',10,/\b(lombardas?|col morada|repollo morado)\b/],
      ['exoticos',12,/\bbruselas\b/],
      ['exoticos',13,/\b(colinabos?|kolhabi|kohlrabi)\b/],
      ['exoticos',14,/\b(col china|pak choi|pak choy|bok choy)\b/],
      ['varios',11,/\b(repollos?|coles?|col)\b/],
      ['exoticos',15,/\b(acelgas?|grelos)\b/],
      ['exoticos',16,/\bberros?\b/],
      ['exoticos',18,/\balbahaca\b/],
      ['exoticos',19,/\bcilantro\b/],
      ['exoticos',20,/\b(hierbabuena|menta)\b/],
      ['exoticos',21,/\bromero\b/],
      ['exoticos',22,/\btomillo\b/],
      ['varios',29,/\b(germinado[s]?|brotes?)\b.*\b(soja|judia)\b/],
      ['exoticos',23,/\b(germinados?|brotes?|alfalfa|alfafa)\b/],
      ['exoticos',25,/\bportobello\b/],
      ['exoticos',27,/\b(shiitake|shitake|shitakes)\b/],
      ['exoticos',28,/\b(trompetas? de la muerte|trompetas?)\b/],
      ['exoticos',26,/\brebozuelos?\b/],
      ['varios',21,/\b(colmenillas?|morelas?)\b/],
      ['varios',22,/\b(boletus|ceps)\b/],
      ['exoticos',24,/\b(champinon(?:es)?|champi(?:s)?)\b/],
      ['exoticos',29,/\b(setas?|cogumelos?|hongos?)\b/],
      ['exoticos',30,/\bcastanas?\b/],
      ['exoticos',31,/\b(nueces?|nuez)\b/],
      ['exoticos',32,/\bcacahuetes?\b/],
      ['varios',30,/\balmendras?\b/],
      ['varios',31,/\bavellanas?\b/],
      ['varios',32,/\bpistachos?\b/],
      ['exoticos',33,/\bcalabazas?\b.*\b(violin|butternut)\b/],
      ['varios',25,/\bcalabazas?\b/],
      ['varios',6,/\bguisantes?\b/],
      ['varios',7,/\btirabeques?\b/],
      ['varios',12,/\bcurcuma\b/],
      ['varios',23,/\b(flores?|pensamientos?)\b/],
      ['varios',24,/\baloe vera\b/],
      ['varios',27,/\bcardos?\b/],
      ['varios',28,/\bajetes?\b/]
    ];
    function actualImage(product,variety){
      const label=normalize([product,variety].filter(Boolean).join(' '));
      const match=photoRules.find(rule=>rule[2].test(label));
      const [sheet,index]=match||['varios',34];
      return sheet==='single'?{file:'producto_'+index+'.webp',index:null,specific:true}:{file:'fotos/'+sheet+'.webp',index,specific:!!match};
    }
    function photo(picture){
      const el=document.createElement('span');el.className='sg-esmeralda-photo';el.setAttribute('aria-hidden','true');
      el.title=picture.specific?'Imagen ilustrativa':'Mercancía sin fotografía específica';
      el.style.setProperty('--sg-photo-image','url("'+asset(picture.file)+'")');
      el.style.setProperty('--sg-photo-size',picture.index===null?'cover':'600% 600%');
      el.style.setProperty('--sg-photo-position',picture.index===null?'center':(picture.index%6*20)+'% '+(Math.floor(picture.index/6)*20)+'%');
      return el;
    }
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
    const link=document.createElement('link');link.rel='stylesheet';link.id='sg-esmeralda-style';link.href=asset('owner-theme.css?v=6');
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
    const orders=new Map(records.orders.map(x=>[x.id,x])),purchases=new Map(records.purchases.map(x=>[x.id,x]));
    for(const row of content.querySelectorAll('#purchaseSheet tr[data-purchase-line]')){
      const button=row.querySelector('button[data-focus="pProduct"]');if(!button)continue;
      if(button.querySelector('.sg-esmeralda-photo'))continue;
      const rec=(row.dataset.kind==='purchase'?purchases:orders).get(row.dataset.purchaseLine);
      if(!rec?.data)continue;
      const picture=photo(actualImage(rec.data.product,rec.data.variety));
      picture.dataset.sgEsmeraldaInsert='1';
      button.dataset.sgEsmeraldaProduct='1';button.prepend(picture);
    }
  }
  function decorateAdditionalProducts(){
    if(typeof records==='undefined')return;
    const orders=new Map(records.orders.map(x=>[x.id,x]));
    const purchases=new Map(records.purchases.map(x=>[x.id,x]));
    function insert(host,product,variety,button=false){
      if(!host||host.querySelector(':scope>.sg-esmeralda-photo'))return;
      const pic=photo(actualImage(product,variety));pic.dataset.sgEsmeraldaInsert='1';
      pic.classList.add('sg-esmeralda-extra-photo');
      if(button)host.dataset.sgEsmeraldaProduct='1';
      host.prepend(pic);
    }
    for(const row of content.querySelectorAll('#dailySheet tr[data-order-id]')){
      const x=orders.get(row.dataset.orderId)?.data;
      if(x)insert(row.querySelector('button[data-field="product"]'),x.product,x.variety,true);
    }
    for(const control of content.querySelectorAll('#dailySheet [data-free-edit]')){
      const x=purchases.get(control.dataset.freeEdit)?.data;
      if(x)insert(control.closest('.item')?.querySelector('b'),x.product,x.variety);
    }
    for(const host of content.querySelectorAll('[data-sg-photo-product]'))insert(host,host.dataset.sgPhotoProduct,host.dataset.sgPhotoVariety);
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
      card.append(photo(actualImage(x.product,x.variety)));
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
    if(logo&&!logo.dataset.sgEsmeraldaLogo){logo.dataset.sgEsmeraldaLogo=logo.getAttribute('src');logo.src=asset('logo_sg_oro.webp?v=188')}
    if(typeof page!=='undefined'&&page==='inicio')homeVisual();
    else content.querySelector('[data-sg-esmeralda-home]')?.remove();
    if(typeof page!=='undefined'&&page==='compras'){purchaseVisual();decorateProducts()}else purchaseMode='pending';
    decorateAdditionalProducts();
  }
  function queue(){if(pending)return;pending=true;queueMicrotask(update);}
  // Escuchamos únicamente las actualizaciones de pantalla e inicio/cierre de sesión.
  new MutationObserver(queue).observe(app,{attributes:true,attributeFilter:['style']});
  new MutationObserver(queue).observe(content,{childList:true});
  new MutationObserver(changes=>{if(changes.some(c=>[...c.addedNodes].some(n=>n.nodeType===1&&(n.matches('[data-sg-photo-product]')||n.querySelector('[data-sg-photo-product]')))))queue()}).observe(content,{childList:true,subtree:true});
  window.addEventListener('sg10-section',queue);
  window.addEventListener('storage',e=>{if(e.key?.startsWith(pref+'-'))queue()});
  queue();
})();
