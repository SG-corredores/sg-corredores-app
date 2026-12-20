import test from "node:test";
import assert from "node:assert/strict";
globalThis.window ??= globalThis;
const { createTools, isYes } = await import("../sg10/aguacatin-tools.js");

const row = (id, data) => ({ id, data });
function setup({ fail = 0, level = "owner", bought = false } = {}) {
  const stored = [], sent = [], changed = [], ideas = [];
  const tools = createTools({
    level, bought: () => bought, update: async row => { changed.push(row); }, health: async () => ({ ok: true }), addImprovement: async text => { ideas.push(text); }, improvements: async () => [],
    market: async query => query, commissions: async () => ({clients:[{id:"c1",name:"Frutas Lugo",commission:12.345,kg:100}]}),
    invoices: async () => [{supplier:"Nufri",client:"Lugo",number:"1",date:"2026-12-18",total:"10.5"}],
    orders: () => [
      row("1",{ clientId:"c1",date:"2026-12-18",product:"Piña",boxes:2.5,quantityUnit:"pales",status:"Pendiente",priceCents:120,priceUnit:"kg" }),
      row("2",{ clientId:"c2",date:"2026-12-18",product:"Tomates rama",boxes:10,quantityUnit:"cajas",status:"Pendiente",supplier:"Puesto 3" }),
      row("3",{ clientId:"c2",date:"2026-12-18",product:"Uva",boxes:1,quantityUnit:"pales",status:"Cancelado" }),
    ],
    clients: () => [row("c1",{name:"Frutas Lugo"}),row("c2",{name:"El Melgo"}),row("c3",{name:"Santi Guadix"}),row("c4",{name:"Santana Benacazón"})],
    read: item => item.data, today: () => "2026-12-18", pending: item => item.id === "1" ? 0.5 : 0, fruit: value => value,
    store: async (request, lines) => { if (fail-- > 0) throw Error("Sin conexión"); stored.push([request,lines]); }, onDraft() {}, wait: async () => {},
    people: async () => [{id:"u1",name:"Santi",push:true},{id:"u2",name:"Ana",push:false},{id:"u3",name:"Ana María",push:true}],
    messages: async () => [{mine:true,name:"Santi",body:"Echa limas",read:true,when:"viernes"}],
    sendMessage: async (request, to, text) => { sent.push([request,to,text]); return {push:to !== "u2"}; },
  });
  const run = (name, args) => tools.run(name,JSON.stringify(args));
  const draft = () => run("preparar_pedido",{cliente:"Lugo",fecha:"2026-12-19",lineas:[{producto:"Piña",cantidad:0.5,unidad:"pales",precio:null,unidad_precio:null,puesto:null}]});
  return { tools, run, draft, stored, sent, changed, ideas };
}

test("only a clear yes counts", () => {
  for (const yes of ["Sí","sí, guárdalo","Vale.","perfecto, adelante","Pues sí","está bien","apúntalo","Apúntalos, por favor","Venga","dale","eso","sí, sí","guárdamelo","apúntamelo","mándaselo","hazlo"]) assert.equal(isYes(yes),true,yes);
  for (const no of ["","no","sí, pero cambia la piña","vale, mejor dos","espera","si tienes tomates dime cuántos quedan para mañana por favor","y tres cajas de kiwi","apúntalo en otro puesto","venga, y tres cajas más","vale, y dos palets de uva","sí, y también limones","vale, otra cosa","eso no","venga, hasta luego","eso lo dejamos"]) assert.equal(isYes(no),false,no);
});
test("queries report pending amounts and skip cancelled orders", async () => {
  const { run } = setup();
  const all = await run("consultar_pedidos",{fecha:null,cliente:null,producto:null,solo_pendientes:false});
  assert.equal(all.total_lineas,2);
  const left = await run("consultar_pedidos",{fecha:null,cliente:null,producto:null,solo_pendientes:true});
  assert.deepEqual(left.lineas,[{cliente:"Frutas Lugo",producto:"Piña",pedido:"2½ palets",falta_por_comprar:"½ palets",precio:"1,2 euros por kg"}]);
  assert.equal((await run("consultar_pedidos",{fecha:null,cliente:null,producto:"tomate",solo_pendientes:false})).total_lineas,1);
});
test("unknown or ambiguous clients are asked, never guessed", async () => {
  const { run } = setup();
  assert.match((await run("suele_llevar",{cliente:"Mercadona",fecha:null})).error,/No sé qué cliente/);
  assert.match((await run("suele_llevar",{cliente:"Sant",fecha:null})).error,/Santi Guadix, Santana/);
});
test("nothing is saved without a yes after the summary", async () => {
  const { tools, run, draft, stored } = setup();
  tools.hear("sí, vale",0,500);
  const { borrador } = await draft();
  assert.match((await run("guardar_pedido",{borrador})).error,/No he oído un sí/);
  tools.hear("no, cambia",5000,5500);
  assert.ok((await run("guardar_pedido",{borrador})).error);
  assert.equal(stored.length,0);
  tools.hear("Sí, guárdalo",9000,9800);
  assert.equal((await run("guardar_pedido",{borrador})).guardado,true);
  assert.equal(stored.length,1);
  assert.ok((await run("guardar_pedido",{borrador})).error);
  assert.equal(stored.length,1);
});
test("a correction makes the previous draft unusable", async () => {
  const { tools, run, draft, stored } = setup();
  const first = await draft(); await draft();
  tools.hear("sí",100,200);
  assert.ok((await run("guardar_pedido",{borrador:first.borrador})).error);
  assert.equal(stored.length,0);
});
test("a tap saves once, and a retry reuses the same request", async () => {
  const { tools, draft, stored } = setup({fail:1});
  await draft();
  await assert.rejects(tools.tapSave(),/Sin conexión/);
  await Promise.all([tools.tapSave(),tools.tapSave()]);
  assert.equal(stored.length,1);
});
test("wrong amounts, past dates and unknown operations are refused", async () => {
  const { run } = setup();
  const line = {producto:"Uva",cantidad:1,unidad:"pales",precio:null,unidad_precio:null,puesto:null};
  const order = (extra, fecha = "2026-12-19") => run("preparar_pedido",{cliente:"Melgo",fecha,lineas:[{...line,...extra}]});
  assert.ok((await order({cantidad:0.3})).error); assert.ok((await order({cantidad:-1})).error);
  assert.ok((await order({},"2026-12-17")).error); assert.ok((await order({unidad:"camiones"})).error);
  assert.ok((await run("borrar_pedido",{})).error);
});
test("a message goes to the right person, once, and only after a yes", async () => {
  const { tools, run, sent, draft, stored } = setup();
  const text = "Echa 20 cajas de limas a Naranjos; ya están apuntadas.";
  const first = await run("preparar_recado",{empleado:"santi",mensaje:text});
  assert.equal(first.para,"Santi");
  assert.ok((await run("enviar_recado",{borrador:first.borrador})).error);
  assert.ok((await run("guardar_pedido",{borrador:first.borrador})).error);
  assert.equal(sent.length,0);
  tools.hear("Sí, mándalo",5000,5600);
  assert.equal((await run("enviar_recado",{borrador:first.borrador})).enviado,true);
  assert.ok((await run("enviar_recado",{borrador:first.borrador})).error);
  assert.deepEqual(sent.map(row => row.slice(1)),[["u1",text]]);
  const order = await draft(); tools.hear("sí",9000,9100);
  assert.ok((await run("enviar_recado",{borrador:order.borrador})).error);
  assert.equal(stored.length,0);
});
test("exact names win, unknown people are asked and missing notices are said", async () => {
  const { run } = setup();
  const ana = await run("preparar_recado",{empleado:"Ana",mensaje:"hola"});
  assert.equal(ana.para,"Ana"); assert.match(ana.aviso,/no tiene activados/);
  assert.match((await run("preparar_recado",{empleado:"Kevin",mensaje:"hola"})).error,/No sé quién es/);
  assert.equal((await run("ver_recados",{})).recados[0].para,"Santi");
});

test("employees consult and dictate new orders, and nothing else", async () => {
  const { tools, run, draft, stored, sent, changed, ideas } = setup({ level: "employee" });
  assert.equal((await run("consultar_pedidos",{fecha:null,cliente:null,producto:null,solo_pendientes:false})).total_lineas,2);
  const { borrador } = await draft();
  assert.ok((await run("guardar_pedido",{borrador})).error);
  assert.equal(stored.length,0);
  tools.hear("sí",100,200);
  assert.equal((await run("guardar_pedido",{borrador})).guardado,true);
  assert.equal(stored.length,1);
  for (const name of ["preparar_cambio","guardar_cambio","preparar_compra","guardar_compra","preparar_recado","enviar_recado","consultar_radar","consultar_comisiones","consultar_facturas","recordar","olvidar","revisar_app","apuntar_mejora"])
    assert.match((await run(name,{mejora:"x"})).error,/solo puede consultar/,name);
  assert.deepEqual([sent.length,changed.length,ideas.length],[0,0,0]);
});
test("an unknown level is treated as an employee", async () => {
  const { draft } = setup({ level: "admin" });
  assert.match((await draft()).error,/solo puede consultar/);
});
test("a manager runs the business but not the app", async () => {
  const { run, draft } = setup({ level: "manager" });
  assert.ok((await draft()).borrador);
  assert.equal((await run("consultar_comisiones",{desde:null,hasta:null,cliente:null})).comision_confirmada,"12,35 euros");
  assert.equal((await run("consultar_facturas",{desde:null,hasta:null,proveedor:"nufri"})).suma,"10,5 euros");
  for (const name of ["revisar_app","apuntar_mejora","ver_mejoras"]) assert.ok((await run(name,{mejora:"x"})).error,name);
});
test("changes need a yes and keep the rest of the order", async () => {
  const { tools, run, changed } = setup();
  const ask = extra => run("preparar_cambio",{cliente:"Lugo",fecha:null,producto:"piñas",accion:"cambiar",cantidad:null,unidad:null,precio:null,unidad_precio:null,puesto:null,nueva_fecha:null,...extra});
  assert.match((await ask({})).error,/ningún cambio/);
  assert.match((await ask({cantidad:0})).error,/cantidad/);
  assert.match((await ask({producto:"kiwi"})).error,/No encuentro/);
  const made = await ask({cantidad:3,precio:1.5});
  assert.equal(made.antes,"2½ palets de Piña"); assert.match(made.despues,/^3 palets de Piña a 1,5 euros por kg/);
  assert.ok((await run("guardar_pedido",{borrador:made.borrador})).error);
  tools.hear("no",0,100); assert.ok((await run("guardar_cambio",{borrador:made.borrador})).error); assert.equal(changed.length,0);
  tools.hear("sí",5000,5200); assert.ok((await run("guardar_cambio",{borrador:made.borrador})).guardado);
  assert.equal(changed[0].data.boxes,3); assert.equal(changed[0].data.priceCents,150); assert.equal(changed[0].data.clientId,"c1"); assert.equal(changed[0].data.status,"Pendiente");
  const cancel = await ask({accion:"anular"});
  tools.hear("sí",9000,9200); await run("guardar_cambio",{borrador:cancel.borrador});
  assert.equal(changed[1].data.status,"Cancelado"); assert.equal(changed[1].data.boxes,2.5);
  assert.match((await setup({bought:true}).run("preparar_cambio",{cliente:"Lugo",producto:"piña",accion:"anular"})).error,/pantalla/);
});
test("improvements are only written down", async () => {
  const { run, ideas } = setup();
  assert.ok((await run("apuntar_mejora",{mejora:" Botón más grande "})).apuntada); assert.deepEqual(ideas,["Botón más grande"]);
});

function market({ buys = [], supplier = "" } = {}) {
  const bought = [], drafts = [], at = "2026-12-19T01:00:00Z";
  const line = (id,product,boxes,quantityUnit,extra = {}) => ({ id, updated_at: at, data: { clientId:"f",date:"2026-12-19",product,boxes,quantityUnit,status:"Pendiente",supplier:"",priceUnit:"kg",priceCents:null,price:null,...extra } });
  const rows = [line("lim","Limón",3,"pales",{supplier}),line("esc","escarola bandeja",30,"cajas"),line("ice","iceberg buenas",2,"pales",{supplier:"Very fruit F"}),line("old","Pera",1,"pales",{date:"2026-12-01",supplier:"Gamero"}),line("old2","Pera",1,"pales",{date:"2026-12-02",supplier:"Gamero"}),line("old3","Pera",1,"pales",{date:"2026-12-02",supplier:"gamero"}),line("old4","Pera",1,"pales",{date:"2026-12-03",supplier:"Peyro"})];
  const purchases = row => buys.filter(item => item.data.orderId === row.id);
  const tools = createTools({ level:"owner", orders:() => rows, purchases, bought: row => purchases(row).length > 0, clients:() => [{id:"f",data:{name:"Frutorbel"}}], read:item => item.data, today:() => "2026-12-19",
    pending:row => row.data.boxes - purchases(row).reduce((sum,item) => sum + (item.data.sgBoughtPallets || item.data.boxes),0) - (row.data.supplier && !purchases(row).length ? row.data.boxes : 0),
    fruit:x => x, buy:async (request,items) => { bought.push([request,items]); }, onDraft:draft => drafts.push(draft), wait:async () => {} });
  const run = (name,args) => tools.run(name,JSON.stringify(args));
  const part = (puesto,cantidad = null,precio = null,unidad_precio = null,unidad = null) => ({puesto,cantidad,unidad,precio,unidad_precio});
  const ask = (producto,...puestos) => run("preparar_compra",{cliente:"Frutorbel",fecha:null,productos:[{producto,puestos}]});
  return { tools, run, ask, part, bought, drafts };
}
test("three pallets split between two stalls, with or without price", async () => {
  const { tools, run, ask, part, bought } = market();
  const made = await ask("limones",part("gamero",2,0.9),part("Peyro",1));
  assert.deepEqual(made.compras,["Limón: 2 palets en Gamero a 0,9 euros por kg y 1 palet en Peyro"]); assert.equal(made.avisos,undefined);
  assert.ok((await run("guardar_compra",{borrador:made.borrador})).error); assert.equal(bought.length,0);
  tools.hear("sí, apúntalo",9000,9100); assert.ok((await run("guardar_compra",{borrador:made.borrador})).guardado);
  assert.deepEqual(bought[0][1],[{order:"lim",stamp:"2026-12-19T01:00:00Z",split:[{supplier:"Gamero",amount:2,price:0.9,priceUnit:"kg"},{supplier:"Peyro",amount:1}]}]);
});
test("one stall for everything, the rest, and several products at once", async () => {
  const { run, ask, part, drafts } = market();
  await ask("limón",part("Gamero")); assert.deepEqual(drafts.at(-1).items,[{order:"lim",stamp:"2026-12-19T01:00:00Z",supplier:"Gamero"}]);
  await ask("limón",part("Gamero",2),part("Peyro")); assert.deepEqual(drafts.at(-1).items[0].split.map(x => x.amount),[2,1]);
  assert.match((await ask("limón",part("Gamero",1))).compras[0],/Quedan por comprar 2 palets/);
  assert.match((await ask("escarola",part("Gamero",10,12,"caja"),part("Peyro",20))).compras[0],/^escarola bandeja: 10 cajas en Gamero a 12 euros por caja y 20 cajas en Peyro$/);
  const both = await run("preparar_compra",{cliente:"Frutorbel",fecha:null,productos:[{producto:"limones",puestos:[part("Gamero")]},{producto:"iceberg",puestos:[part(null,null,1.1)]}]});
  assert.deepEqual(both.compras,["Limón: 3 palets en Gamero","iceberg buenas: 2 palets en Very fruit F a 1,1 euros por kg"]);
  assert.deepEqual(drafts.at(-1).items[1],{order:"ice",stamp:"2026-12-19T01:00:00Z",price:1.1,priceUnit:"kg"});
});
test("mistakes are asked, never guessed", async () => {
  const { ask, part } = market();
  assert.match((await ask("limón",part("Gamero",3),part("Peyro",1))).error,/Te pasas: de Limón solo faltan 3 palets/);
  assert.match((await ask("limón",part("Gamero"),part("Peyro"))).error,/cuánto va en cada puesto/);
  assert.match((await ask("limón",part("Gamero",2,null,null,"cajas"))).error,/apuntado como 3 palets/);
  assert.match((await ask("limón",part(null))).error,/Falta el puesto/);
  assert.match((await ask("kiwi",part("Gamero"))).error,/No encuentro/);
  assert.match((await ask("limón",part("Gamera"))).avisos[0],/«Gamera» como «Gamero»/);
  assert.match((await ask("limón",part("Pyero"))).avisos[0],/«Pyero» como «Peyro»/);
  assert.match((await market({supplier:"Peyro"}).ask("limón",part("Gamero"))).avisos[0],/estaba en Peyro y pasa a Gamero/);
});
test("a price can be added later to what was bought", async () => {
  const buys = [{id:"p1",updated_at:"t1",data:{orderId:"lim",supplier:"Gamero",sgBoughtPallets:2}},{id:"p2",updated_at:"t2",data:{orderId:"lim",supplier:"Peyro",sgBoughtPallets:1}}];
  const { ask, part, drafts, run } = market({ buys });
  await ask("limón",part("peyro",null,0.8)); assert.deepEqual(drafts.at(-1).items,[{order:"lim",stamp:"2026-12-19T01:00:00Z",purchase:"p2",purchaseStamp:"t2",price:0.8,priceUnit:"kg"}]);
  assert.match((await ask("limón",part(null,null,0.8))).error,/a cuál pone el precio/);
  assert.match((await ask("limón",part("Gamero",1))).error,/ya está comprado entero/);
  const seen = await run("consultar_compras",{desde:null,hasta:null,cliente:null,producto:"limon",puesto:null});
  assert.deepEqual(seen.lineas.map(x => [x.producto,x.puesto]),[["2 palets de Limón","Gamero"],["1 palet de Limón","Peyro"]]);
});
test("employees cannot record purchases by voice", async () => {
  assert.match((await setup({level:"employee"}).run("preparar_compra",{})).error,/solo puede consultar/);
});
test("what it learns: real clients only, never a client's own name, and employees cannot teach", async () => {
  const known = [];
  const make = level => createTools({ level, orders: () => [], read: item => item.data, today: () => "2026-12-18", onDraft() {},
    clients: () => [row("c1",{name:"Huerta los Naranjos"}),row("c2",{name:"Fuentes"})],
    learn: async item => { known.push(item); }, forget: async said => said === "naranjitos" ? 1 : 0, learned: async () => known });
  const run = (name, args, level = "owner") => make(level).run(name,JSON.stringify(args));
  assert.equal((await run("recordar",{oido:"naranjitos",significa:"naranjos",tipo:"cliente"})).significa,"Huerta los Naranjos");
  assert.deepEqual(known,[{heard:"naranjitos",means:"Huerta los Naranjos",kind:"cliente"}]);
  assert.match((await run("recordar",{oido:"los del norte",significa:"Mercadona",tipo:"cliente"})).error,/No sé qué cliente/);
  assert.match((await run("recordar",{oido:"fuentes",significa:"naranjos",tipo:"cliente"})).error,/nombre de un cliente/);
  assert.ok((await run("recordar",{oido:"na",significa:"naranjos",tipo:"cliente"})).error);
  assert.match((await run("recordar",{oido:"papas",significa:"patatas",tipo:"producto"},"employee")).error,/solo puede consultar/);
  assert.equal((await run("ver_aprendido",{},"manager")).total,1);
  assert.equal((await run("olvidar",{oido:"naranjitos"})).olvidado,true);
  assert.match((await run("olvidar",{oido:"otra cosa"})).error,/No tengo aprendido/);
  assert.equal(known.length,1);
});
test("tells when something was entered, in Madrid time, and by whom", async () => {
  const asked = [];
  const list = [row("a",{clientId:"c1",date:"2026-12-19",product:"Limas",boxes:20,quantityUnit:"cajas"}),row("b",{clientId:"c1",date:"2026-12-19",product:"Limas",boxes:20,quantityUnit:"cajas"}),
    row("c",{clientId:"c2",date:"2026-12-20",product:"Uva",boxes:1,quantityUnit:"pales",status:"Cancelado"}),row("d",{clientId:"c1",date:"2026-12-19",product:"Limas",boxes:5,quantityUnit:"cajas"})];
  const tools = createTools({ level: "employee", orders: () => list, read: item => item.data, today: () => "2026-12-19", onDraft() {}, clients: () => [row("c1",{name:"Carrillo"}),row("c2",{name:"Fuentes"})],
    created: async (from, to) => { asked.push([from,to]); return [{order:"b",by:"Santi",at:"2026-12-19T08:47:36+00:00"},{order:"a",by:"Santi",at:"2026-12-19T08:35:51+00:00"},{order:"c",by:null,at:"2026-12-19T06:10:00+00:00"},
      {order:"d",by:"Ana",at:"2026-12-18T22:30:00+00:00"},{order:"borrado",by:"Ana",at:"2026-12-19T08:40:00+00:00"}]; } });
  const run = args => tools.run("consultar_hora",JSON.stringify({producto:null,cliente:null,dia:null,hora:null,...args}));
  const limes = await run({producto:"lima",cliente:"carrillo"});
  assert.deepEqual(limes.apuntados.map(item => item.apuntado + " " + item.por),["2026-12-19 a las 09:47 Santi","2026-12-19 a las 09:35 Santi","2026-12-18 a las 23:30 Ana"]);
  assert.deepEqual(asked[0],["2026-12-16T22:00:00Z","2026-12-19T23:00:00Z"]);
  assert.deepEqual((await run({hora:"9:40"})).apuntados.map(item => item.apuntado),["2026-12-19 a las 09:35","2026-12-19 a las 09:47"]);
  const early = await run({hora:"07:00"});
  assert.deepEqual([early.total,early.apuntados[0].por,early.apuntados[0].estado],[1,"sin nombre","anulado"]);
  assert.match((await run({hora:"15:00"})).aviso,/cerca de esa hora/);
  assert.ok((await run({})).error); assert.ok((await run({hora:"luego"})).error);
});
test("the price outlook gives frequencies and stays silent without data", async () => {
  const { priceOutlook } = await import("../sg10/market-outlook.js");
  const quotes = [], add = (key, values, extra = {}) => values.forEach(([date,price]) => quotes.push({ key, label: key, market: "Mercabarna", unit: "€/kg", type: "publication", spanish: true, target: false, date, price, ...extra }));
  for (let i = 0; i < 20; i++) add("m" + i,[["2026-11-27",1],["2026-12-04",1.2],["2026-12-11",i < 12 ? 1 : i < 16 ? 1.2 : 1.4]]);
  add("limon",[["2026-11-20",1],["2026-12-11",1],["2026-12-18",1.2]],{target:true});
  const r = priceOutlook(quotes,"2026-12-19");
  assert.equal(r.next.likely,"down"); assert.equal(r.next.cases,20); assert.equal(Math.round(r.next.down * 10),6);
  assert.equal(Math.round(r.week * 100),20); assert.equal(Math.round(r.month * 100),20);
  assert.equal(priceOutlook(quotes.slice(0,15).concat(quotes.slice(-3)),"2026-12-19").next,null);
  assert.equal(priceOutlook(quotes,"2027-01-20").items.length,0);
  const tools = level => createTools({ level, orders: () => [], clients: () => [], read: x => x, today: () => "2026-12-19", onDraft() {}, outlook: async query => query });
  assert.deepEqual(await tools("manager").run("prevision_precio",'{"producto":"limón","mercado":null}'),{product:"limón",market:""});
  assert.match((await tools("employee").run("prevision_precio",'{"producto":"limón","mercado":null}')).error,/solo puede/);
});
test("an order goes to the screen and is not read aloud, unless the screen is off", async () => {
  let visible = true;
  const tools = createTools({ orders: () => [], read: item => item.data, today: () => "2026-12-19", fruit: value => value, onDraft() {}, onScreen: () => visible, clients: () => [row("c1",{name:"Carrillo"}),row("c2",{name:"Fuentes"})] });
  const order = cliente => tools.run("preparar_pedido",JSON.stringify({cliente,fecha:"2026-12-20",lineas:[{producto:"Limas",cantidad:20,unidad:"cajas",precio:null,unidad_precio:null,puesto:null}]}));
  assert.match((await order("Carrillo")).siguiente,/no lo leas.*solo «Míralo»/);
  visible = false;
  assert.match((await order("Carrillo")).siguiente,/di el resumen/);
});
test("a client misheard by a letter is understood only when nothing else is close", async () => {
  const make = names => createTools({ level: "owner", orders: () => [], read: item => item.data, today: () => "2026-12-19", onDraft() {}, learn: async () => {}, clients: () => names.map((name,i) => row("c" + i,{name})) });
  const who = (names, cliente) => make(names).run("suele_llevar",JSON.stringify({cliente,fecha:null}));
  assert.equal((await who(["Carrillo","Fuentes"],"Carrilo")).cliente,"Carrillo");
  assert.equal((await who(["Fuentes","Fuertes"],"Fuertes")).cliente,"Fuertes");
  assert.match((await who(["Fuentes","Fuertes"],"Fuerntes")).error,/No sé qué cliente/);
  assert.match((await who(["Carrillo","Fuentes"],"Mercadona")).error,/No sé qué cliente/);
  assert.match((await make(["Carrillo"]).run("recordar",JSON.stringify({oido:"el de abajo",significa:"Carrilo",tipo:"cliente"}))).error,/No sé qué cliente/);
});
test("a letter misheard in a product or stall is fixed only when one name is close, and shown", async () => {
  const drafts = [], line = (product, supplier = "") => ({ data: { clientId: "c1", date: "2026-12-01", product, supplier, boxes: 1, quantityUnit: "cajas", status: "Pendiente" } });
  const history = [line("Patatas","Gamero"),line("Patatas","Gamero"),line("Tomate rama","Peyro"),line("Tomate rama","Peyro"),line("Pera","Salas"),line("Pera","Salas"),line("Piña","Salas"),line("Piña")];
  const tools = createTools({ orders: () => history, read: x => x.data, today: () => "2026-12-19", fruit: v => v, onDraft: d => drafts.push(d), clients: () => [row("c1",{name:"Carrillo"})] });
  const order = (producto, puesto = null) => tools.run("preparar_pedido",JSON.stringify({cliente:"Carrillo",fecha:"2026-12-20",lineas:[{producto,cantidad:2,unidad:"cajas",precio:null,unidad_precio:null,puesto}]}));
  let r = await order("patatsa","Gamera");
  assert.deepEqual([drafts.at(-1).lines[0].product,drafts.at(-1).lines[0].supplier],["Patatas","Gamero"]);
  assert.equal(r.corregido.length,2); assert.match(drafts.at(-1).notes[0],/«patatsa» como «Patatas»/);
  r = await order("tomate rana"); assert.equal(drafts.at(-1).lines[0].product,"Tomate rama");
  r = await order("Pira"); assert.equal(drafts.at(-1).lines[0].product,"Pira"); assert.equal(r.corregido,undefined);
  r = await order("Patatas"); assert.equal(r.corregido,undefined);
  r = await order("Aguacate"); assert.equal(drafts.at(-1).lines[0].product,"Aguacate");
});
test("pallet formats: asks for the goods of the day without one, and saves only whole numbers", async () => {
  const saved = [], line = (product, quantityUnit, boxes, date = "2026-12-20") => ({ data: { clientId: "c1", date, product, boxes, quantityUnit, status: "Pendiente" } });
  const rows = [line("Puerros","cajas",10),line("Puerros","cajas",5),line("Patatas","sacos",8),line("Limón","pales",2),line("Uva","cajas",3),line("Puerros","cajas",4),line("Kiwi","cajas",9,"2026-12-19")];
  const make = level => createTools({ level, orders: () => rows, read: x => x.data, today: () => "2026-12-20", fruit: v => v, onDraft() {}, clients: () => [],
    formats: async () => [{ product: "uva", unit: "cajas", base: "120x100", capacity: 100 }], addFormat: async item => { saved.push(item); } });
  const r = await make("owner").run("palets_sin_formato",'{"fecha":null}');
  assert.deepEqual(r.preguntar_primero.map(x => [x.producto,x.unidad,x.pedidas_hoy]),[["Puerros","cajas",19],["Patatas","sacos",8]]);
  assert.equal((await make("manager").run("apuntar_formato",'{"producto":"Puerros","unidad":"cajas","por_palet":120}')).apuntado,true);
  assert.deepEqual(saved,[{product:"Puerros",supplier:"",packaging:"",unit:"cajas",base:"120x100",capacity:120}]);
  assert.ok((await make("owner").run("apuntar_formato",'{"producto":"Puerros","unidad":"cajas","por_palet":12.5}')).error);
  assert.match((await make("employee").run("palets_sin_formato","{}")).error,/solo puede/);
});
