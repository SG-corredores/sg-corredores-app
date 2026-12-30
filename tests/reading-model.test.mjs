import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { readingModel, readingChatOptions, readingResponsesOptions } from "../supabase/functions/_shared/sg10-ai-model.ts";

const source = name => stripTypeScriptTypes(readFileSync(new URL("../supabase/functions/"+name+"/index.ts", import.meta.url), "utf8").replace(/^import .*$/gm,""),{mode:"transform"});
const expectedChat = {model:"gpt-6-luna",store:false,reasoning_effort:"none"};
const expectedResponses = {model:"gpt-6-luna",store:false,reasoning:{effort:"none"}};
test("configured retired aliases and snapshots cannot keep the old model",()=>{
  for(const name of [undefined,"","  ","gpt-4.1-mini","gpt-4.1-mini-2025-04-14","gpt-4.1","gpt-4.1-2025-04-14","gpt-4o","gpt-4o-2024-08-06","gpt-4o-mini-2024-07-18","gpt-4.1-nano","gpt-6-luna"]){
    assert.equal(readingModel(name),"gpt-6-luna");
    assert.deepEqual(readingChatOptions(name),expectedChat);
    assert.deepEqual(readingResponsesOptions(name),expectedResponses);
  }
});
test("a deliberately configured alternative is preserved without unsupported reasoning flags",()=>{
  assert.deepEqual(readingChatOptions("gpt-6.2-sol"),{model:"gpt-6.2-sol",store:false});
  assert.deepEqual(readingResponsesOptions("gpt-6.2-sol"),{model:"gpt-6.2-sol",store:false});
});
function fakeDeno(env) {let handler;return {env:{get:k=>env[k]},serve:fn=>{handler=fn;},get handle(){return handler;}};}
const call = (handler,body,authorized=true) => handler(new Request("https://example.test/sg", {method:"POST",headers:authorized?{Authorization:"Bearer invented"}:{},body:JSON.stringify(body)}));
const quiet={...console,error(){},warn(){}};
const baseEnv={OPENAI_API_KEY:"fake-key",SUPABASE_URL:"https://example.test",SUPABASE_SERVICE_ROLE_KEY:"never-a-real-key",SUPABASE_ANON_KEY:"fake-anon"};
const orderLine=(product, cantidad, unidad, origen="texto",lectura=product)=>({producto:product,variedad:"",cantidad,unidad,precio:null,origen,lectura});
const fixture=file=>readFileSync(new URL("./fixtures/ia-luna/"+file,import.meta.url));
const photo="data:image/png;base64,"+fixture("pedido.png").toString("base64");
async function interpret({body,answer,model,member=true,authorized=true}){
  const calls=[];const deno=fakeDeno({...baseEnv,OPENAI_MODEL:model});
  const q={select(){return q},eq(){return q},in(){return q},limit(){return {data:member?[{workspace_id:"test"}]:[]}}};
  const admin={auth:{getUser:async()=>({data:{user:{id:"test"}}})},from:()=>q,rpc:async()=>({data:true})};
  const fetch=async(url,options)=>{
    assert.equal(url,"https://api.openai.com/v1/chat/completions");const payload=JSON.parse(options.body);calls.push(payload);
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({...answer,...(calls.length>1?{revisionCompleta:true}:{})})}}]});
  };
  new Function("Deno","createClient","readingChatOptions","fetch","console",source("sg-interpretar"))(deno,()=>admin,readingChatOptions,fetch,quiet);
  const response=await call(deno.handle,body,authorized);return {status:response.status,body:await response.json(),calls};
}
test("text order traverses the actual handler, retains half pallet, explicit units and fruit aliases",async()=>{
  const text="1/2 palet iceberg\n15 Kanzi\n2 sacos patatas\n2 cajas Kiwi Gold";
  const answer={lineas:[orderLine("Iceberg",0.5,"palet"),orderLine("Kanzi",15,null),orderLine("Patatas",2,"sacos"),orderLine("Kiwi Gold",2,"cajas")]};
  const r=await interpret({body:{texto:text},answer,model:"gpt-4.1-mini"});
  assert.equal(r.status,200);assert.equal(r.calls.length,1);const p=r.calls[0];
  for(const [k,v] of Object.entries(expectedChat))assert.equal(p[k],v);
  assert.deepEqual(p.response_format,{type:"json_object"});
  assert.equal(JSON.parse(p.messages[1].content[0].text).texto,text);
  assert.deepEqual(r.body.lineas.map(l=>[l.producto,l.cantidad,l.unidad]),[["Iceberg",0.5,"pales"],["Manzanas Kanzi",15,"cajas"],["Patatas",2,"sacos"],["Kiwi Gold",2,"cajas"]]);
});
test("photo goes through both readings with the same model and preserves reviewed quantities",async()=>{
  const r=await interpret({body:{fotos:[photo]},answer:{lineas:[orderLine("Kiwi",10,"cajas","foto 1","10 cajas kiwi"),orderLine("Pera conferencia",2,"pales","foto 1","2 palets pera conferencia"),orderLine("Iceberg",0.5,"palet","foto 1","1/2 palet iceberg")]}});
  assert.equal(r.status,200);assert.equal(r.calls.length,2);
  for(const p of r.calls){
    assert.equal(p.model,"gpt-6-luna");assert.equal(p.reasoning_effort,"none");assert.equal(p.store,false);
    assert.equal(p.messages[1].content.find(x=>x.type==="image_url").image_url.url,photo);
  }
  assert.equal(r.body.revision,"realizada");assert.deepEqual(r.body.lineas.map(x=>[x.cantidad,x.unidad]),[[10,"cajas"],[2,"pales"],[0.5,"pales"]]);
});
test("order permission checks occur before any OpenAI request",async()=>{
  const r=await interpret({body:{texto:"10 kiwi"},answer:{lineas:[]},member:false});
  assert.equal(r.status,403);assert.equal(r.calls.length,0);
  const missing=await interpret({body:{texto:"10 kiwi"},answer:{lineas:[]},authorized:false});
  assert.equal(missing.status,401);assert.equal(missing.calls.length,0);
});
const pdf=fixture("factura.pdf").toString("base64");
const invoice={tipo:"factura",proveedor:"Proveedor Ficticio",cif_proveedor:"B00000000",cliente:"Cliente Ficticio",cif_cliente:"B11111111",numero:"PRUEBA-001",fecha:"2026-12-30",numero_original:null,destino_comercial:null,base:100,iva:4,total:104,lineas:[{producto:"Kiwi",variedad:null,bultos:5,tara:0,kilos_netos:20,precio:5,unidad_precio:"kg",importe:100,iva_porcentaje:4,importe_con_iva:104}]};
async function scan({doc=invoice,model,allowed=true,authorized=true,incomplete=false,duplicate=false}={}){
  const calls=[],rows=[],uploads=[];const deno=fakeDeno({...baseEnv,SG10_INVOICE_MODEL:model});
  const from=table=>{
    let row;const q={select(){return q},eq(){return q},maybeSingle(){return {data:table==="sg_clients"?{data:{name:"Cliente Ficticio"}}:duplicate?{id:"old"}:null}},insert(value){row=value;rows.push(row);return q},single(){return {data:{id:"new"}}}};return q;
  };
  const admin={auth:{getUser:async()=>({data:{user:{id:"owner"}}})},from,rpc:async()=>({data:true}),storage:{from:()=>({upload:async(...a)=>{uploads.push(a);return {error:null}}})}};
  const caller={rpc:async()=>({data:allowed})};
  const fetch=async(url,options)=>{
    assert.equal(url,"https://api.openai.com/v1/responses");
    calls.push(JSON.parse(options.body));
    return Response.json({status:incomplete?"incomplete":"completed",output:[{content:[{type:"output_text",text:JSON.stringify(doc)}]}]});
  };
  let clients=0;new Function("Deno","createClient","readingResponsesOptions","fetch","console",source("sg10-escanear-factura"))(deno,()=>clients++===0?admin:caller,readingResponsesOptions,fetch,quiet);
  const response=await call(deno.handle,{pdf:doc.tipo==="abono"?fixture("abono.pdf").toString("base64"):pdf,client:"test-c"},authorized);return {status:response.status,body:await response.json(),calls,rows,uploads};
}
test("scanned PDF uses Luna strict schema, preserves invoice fields and private visibility",async()=>{
  const r=await scan({model:"gpt-4.1-mini-2025-04-14"});
  assert.equal(r.status,200);assert.equal(r.body.read,true);assert.equal(r.uploads.length,1);
  const p=r.calls[0];assert.equal(p.model,"gpt-6-luna");assert.deepEqual(p.reasoning,{effort:"none"});assert.equal(p.store,false);
  assert.equal(p.text.format.type,"json_schema");assert.equal(p.text.format.strict,true);assert.equal(p.text.format.name,"factura_escaneada");
  assert.equal(p.input[0].content[0].file_data,"data:application/pdf;base64,"+pdf);
  const saved=r.rows[0].invoice_data;for(const k of Object.keys(invoice))assert.deepEqual(saved[k],invoice[k]);assert.equal(saved.visible_cliente,false);assert.equal(saved.client_id,"test-c");
});
test("scanned credit remains a credit with signed kilos and totals",async()=>{
  const doc={...invoice,tipo:"abono",numero:"AB-001",numero_original:"PRUEBA-001",base:-100,iva:-4,total:-104,lineas:[{...invoice.lineas[0],bultos:-5,kilos_netos:-20,importe:-100,importe_con_iva:-104}]};
  const r=await scan({doc});
  assert.equal(r.body.read,true);assert.equal(r.rows[0].invoice_data.tipo,"abono");assert.equal(r.rows[0].invoice_data.lineas[0].kilos_netos,-20);assert.equal(r.rows[0].invoice_data.total,-104);
});
test("scanned document incomplete: original preserved for manual reading, not treated as extracted",async()=>{
  const r=await scan({incomplete:true});
  assert.equal(r.status,200);assert.equal(r.body.read,false);assert.equal(r.uploads.length,1);assert.deepEqual(r.rows[0].invoice_data.lineas,[]);
});
test("scan permission and duplicate checks avoid API calls and writes",async()=>{
  const forbidden=await scan({allowed:false});assert.equal(forbidden.status,403);assert.equal(forbidden.calls.length,0);assert.equal(forbidden.uploads.length,0);
  const absent=await scan({authorized:false});assert.equal(absent.status,401);assert.equal(absent.calls.length,0);
  const same=await scan({duplicate:true});assert.equal(same.body.repeated,true);assert.equal(same.calls.length,0);assert.equal(same.rows.length,0);
});
