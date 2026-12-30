import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const js=fs.readFileSync(new URL('../sg10/esmeralda/owner-theme.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../sg10/esmeralda/owner-theme.css',import.meta.url),'utf8');
const gate=js.match(/const space=.*?;/)[0]+'\n'+js.match(/const allowed=.*?;/)[0]+'\nallowed();';
const base={user:{id:'test',is_anonymous:false},role:'owner',workspace:'abcdbeef-08b8-4d42-ac70-07ac691ae59a',app:{style:{display:'block'}}};
test('el propietario autenticado del espacio es el único elegible',()=>assert.equal(vm.runInNewContext(gate,base),true));
for(const [label,over] of Object.entries({
 empleado:{role:'employee'},encargado:{role:'manager'},cliente:{role:'customer'},mozo:{role:'loader'},anonimo:{user:{id:'a',is_anonymous:true}},cerrado:{user:null},otroEspacio:{workspace:'otro'},oculto:{app:{style:{display:'none'}}},previoLogin:{app:{style:{display:''}}}
}))test('no aplica la prueba a '+label,()=>assert.equal(vm.runInNewContext(gate,{...base,...over}),false));
test('preferencia individual: no usa base de datos ni cambia permisos',()=>{assert.match(js,/localStorage\.setItem\(pref\+'-'\+user\.id/);assert.doesNotMatch(js,/\b(fetch|api|supabase)\s*\(/);assert.match(js,/if\(!eligible\)/)});
test('pide el CSS solo para usuario elegible con modo deseado',()=>{assert.match(js,/wanted=eligible&&opted\(\);\s*if\(wanted\)ensureStyles\(\)/);assert.match(js,/active=wanted&&styleReady/)});
test('el modo de impresión no hereda las reglas de pantalla',()=>{assert.match(css,/@media screen/);assert.match(css,/@media print\{\[data-sg-esmeralda-insert\],\[data-sg-esmeralda-setting\]\{display:none!important\}\}/)});
test('fondo marfil, tarjetas claras y texto oscuro solo para la prueba',()=>{
  assert.match(css,/--sg-bg:#f5efdf/);
  assert.match(css,/--sg-ivory:#fffbf2/);
  assert.match(css,/--sg-text:#13261e/);
  assert.match(css,/body\.sg-esmeralda-owner #app\{background:var\(--sg-bg\)!important\}/);
  assert.match(css,/body\.sg-esmeralda-owner #app \.sgtile\{background:var\(--sg-ivory\)!important/);
  const luminance=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
    .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  for(const [fg,bg] of [['13261e','f5efdf'],['0b2e22','fffbf2'],['4f5f56','fffbf2'],['4f5f56','f5efdf'],['0b6345','fffbf2']]){
    const [dark,light]=[luminance(fg),luminance(bg)].sort((a,b)=>a-b);
    assert.ok((light+.05)/(dark+.05)>=4.5,fg+' / '+bg);
  }
  assert.match(js,/owner-theme\.css\?v=7/);
});
const progressSource=js.slice(js.indexOf('  function purchaseProgress('),js.indexOf('  const splitLabel='));
const progress=vm.runInNewContext(progressSource+';purchaseProgress');
const row=(id,data={})=>({id,data:{date:'2026-12-30',clientId:'A',boxes:20,status:'Pendiente',...data}});
test('progreso de compra usa líneas y excluye fecha, cliente, canceladas, no carga y ajenas',()=>{
 const rows=[row('a'),row('b'),row('c'),row('d',{date:'2026-12-29'}),row('e',{clientId:'B'}),row('f',{status:'Cancelado'}),row('g',{sgNoCarga:true}),row('h'),row('i',{boxes:0})];
 const v=progress(rows,'2026-12-30','A',id=>id!=='h',r=>({a:5,b:0,c:0}[r.id]??10));
 assert.equal(v.total,3);assert.equal(v.percent,67);assert.equal(v.waiting.length,1);assert.equal(v.resolved.length,2);
});
test('progreso sin pedidos no inventa avances',()=>{
 const v=progress([],'2026-12-30','',()=>true,()=>0);assert.equal(v.total,0);assert.equal(v.percent,0);
});
test('filtros y tarjetas preservan los controles de compra y el ámbito de asignaciones',()=>{
 assert.match(js,/sg10CanSeePendingOrder/);assert.match(js,/sg10QuantityToSource/);
 assert.match(js,/sg10PendingAssignmentState/);assert.match(js,/window\.sg10OpenMyPurchaseList\?\.\(\)/);
 assert.match(js,/purchaseMode!=='all'/);assert.match(css,/body\.sg-esmeralda-owner #purchaseSheet \.sg-esmeralda-buy-filters/);
 assert.match(js,/n\.textContent=n\.dataset\.sgEsmeraldaLabel/);
});
const resolverSource=js.slice(js.indexOf('    const normalize='),js.indexOf('    function photo('));
const resolvePhoto=vm.runInNewContext(resolverSource+';actualImage');
test('imágenes de mercancías habituales, variedades y escritura real',()=>{
 const pairs=[
 ['Kakis clasico','frutas',0],['uva Jumbo','frutas',1],['uva red globe','frutas',2],['uva negra','frutas',3],
 ['Cebolla dulce','verduras',10],['Cebollas moradas','verduras',11],['pimiento naranja','verduras',8],
 ['kiwi gold','varios',20],['tomate pera','verduras',31],['tomate cherry amarillo','varios',18],['tomate kumato','varios',17],
 ['ñame','raros',0],['níscalos','raros',1],['rebozuelos','exoticos',26],['trompetas de la muerte','exoticos',28],
 ['hinojo granel','exoticos',4],['parsenips','exoticos',2],['Fresón','single',null],['Kiwi Zespri','single',null]
 ];
 for(const [label,sheet,index] of pairs){const photo=resolvePhoto(label);assert.equal(photo.specific,true,label);assert.equal(photo.index,index,label);if(sheet!=='single') assert.equal(photo.file,'fotos/'+sheet+'.webp',label);}
 assert.equal(resolvePhoto('Variado').specific,false);assert.equal(resolvePhoto('género por confirmar').index,34);
});
test('todas las mercancías tienen imagen, y los atlas están incluidos en el proyecto',()=>{
 for(const word of ['','Género desconocido','mandarina','Aguacate','manzana golden marlene','Kanzi']){const result=resolvePhoto(word);assert.ok(fs.existsSync(new URL('../sg10/esmeralda/'+result.file,import.meta.url)))}
 for(const atlas of ['frutas','verduras','exoticos','varios','raros']){const file=fs.readFileSync(new URL('../sg10/esmeralda/fotos/'+atlas+'.webp',import.meta.url));assert.equal(file.toString('ascii',8,12),'WEBP');assert.ok(file.length<150000)}
});
test('fotos de pedidos y recepción no alteran los controles de compra ni impresión',()=>{
 assert.match(js,/#dailySheet tr\[data-order-id\]/);assert.match(js,/button\[data-field="product"\]/);
 assert.match(js,/\[data-sg-photo-product\]/);assert.match(js,/pic\.dataset\.sgEsmeraldaInsert='1'/);
 assert.match(css,/body\.sg-esmeralda-owner #app #content #dailySheet table:not\(\.sg-work-orders\)/);
 const work=fs.readFileSync(new URL('../sg10/purchase-work.js',import.meta.url),'utf8');
 assert.match(work,/<summary data-sg-photo-product=/);assert.match(work,/<b data-sg-photo-product=/);
 assert.match(work,/data-receipt=/);assert.match(work,/data-confirm-buy=/);
});
test('pedidos móvil usa una fila de tabla y tres columnas sin modificar Compras',()=>{
 const compact=css.slice(css.indexOf('/* Pedidos vuelve a la tabla'));
 assert.match(compact,/tbody tr\[data-order-id\]\{display:table-row\}/);
 assert.match(compact,/tbody tr\[data-order-id\] td\{display:table-cell/);
 assert.doesNotMatch(compact,/display:grid|#purchaseSheet/);
 assert.match(compact,/thead th:first-child\{width:48%\}/);
});
