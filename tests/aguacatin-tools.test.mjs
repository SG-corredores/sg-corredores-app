import test from "node:test";
import assert from "node:assert/strict";
globalThis.window ??= globalThis;
const { createTools, isYes } = await import("../sg10/aguacatin-tools.js");

const row = (id, data) => ({ id, data });
function setup({ fail = 0 } = {}) {
  const stored = [];
  const tools = createTools({
    orders: () => [
      row("1",{ clientId:"c1",date:"2026-12-18",product:"Piña",boxes:2.5,quantityUnit:"pales",status:"Pendiente",priceCents:120,priceUnit:"kg" }),
      row("2",{ clientId:"c2",date:"2026-12-18",product:"Tomates rama",boxes:10,quantityUnit:"cajas",status:"Pendiente",supplier:"Puesto 3" }),
      row("3",{ clientId:"c2",date:"2026-12-18",product:"Uva",boxes:1,quantityUnit:"pales",status:"Cancelado" }),
    ],
    clients: () => [row("c1",{name:"Frutas Lugo"}),row("c2",{name:"El Melgo"}),row("c3",{name:"Santi Guadix"}),row("c4",{name:"Santana Benacazón"})],
    read: item => item.data, today: () => "2026-12-18", pending: item => item.id === "1" ? 0.5 : 0, fruit: value => value,
    store: async (request, lines) => { if (fail-- > 0) throw Error("Sin conexión"); stored.push([request,lines]); }, onDraft() {}, wait: async () => {},
  });
  const run = (name, args) => tools.run(name,JSON.stringify(args));
  const draft = () => run("preparar_pedido",{cliente:"Lugo",fecha:"2026-12-19",lineas:[{producto:"Piña",cantidad:0.5,unidad:"pales",precio:null,unidad_precio:null,puesto:null}]});
  return { tools, run, draft, stored };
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
