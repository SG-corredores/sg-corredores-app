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
  for (const yes of ["Sí","sí, guárdalo","Vale.","perfecto, adelante","Pues sí","está bien"]) assert.equal(isYes(yes),true,yes);
  for (const no of ["","no","sí, pero cambia la piña","vale, mejor dos","espera","si tienes tomates dime cuántos quedan para mañana por favor","y tres cajas de kiwi"]) assert.equal(isYes(no),false,no);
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

test("employees can only consult, whatever the model asks for", async () => {
  const { run, draft, stored, changed, ideas } = setup({ level: "employee" });
  assert.equal((await run("consultar_pedidos",{fecha:null,cliente:null,producto:null,solo_pendientes:false})).total_lineas,2);
  assert.equal((await run("consultar_compras",{desde:null,hasta:null,cliente:null,producto:null,puesto:null})).total_lineas,1);
  assert.match((await draft()).error,/solo puede consultar/);
  for (const name of ["preparar_cambio","preparar_recado","consultar_radar","consultar_comisiones","consultar_facturas","revisar_app","apuntar_mejora","ver_mejoras"])
    assert.match((await run(name,{})).error,/solo puede consultar/,name);
  assert.deepEqual([stored,changed,ideas],[[],[],[]]);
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
