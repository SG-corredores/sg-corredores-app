// Test de API real, aislado: solo ejemplos ficticios. NO se ejecuta con node --test tests/*.test.mjs.
// Use una clave de un proyecto de pruebas, nunca una clave de producción.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { readingChatOptions, readingResponsesOptions } from "../supabase/functions/_shared/sg10-ai-model.ts";
const fixture = file => readFileSync(new URL("./fixtures/ia-luna/"+file,import.meta.url));
const source = name => readFileSync(new URL("../supabase/functions/"+name+"/index.ts",import.meta.url),"utf8");
// Usar literalmente las instrucciones y el esquema de la función desplegable.
const orderInstructions = new Function(source("sg-interpretar").match(/const instructions = `[\s\S]*?`;/)[0]+"return instructions;")();
function invoiceConfig(name) {
  const section=source(name).match(/const systemPrompt = \[[\s\S]*?const invoiceSchema = objectSchema\([\s\S]*?\n\}\);/)[0];
  return new Function(stripTypeScriptTypes(section,{mode:"transform"})+";return {systemPrompt,invoiceSchema};")();
}
const photo="data:image/png;base64,"+fixture("pedido.png").toString("base64");
const orders=[
 {title:"pedido de texto",texto:"1/2 palet iceberg\n15 Kanzi\n2 sacos patatas",images:[],expected:[0.5,15,2]},
 {title:"pedido en foto",texto:"",images:[photo],expected:[10,2,0.5]}
];
const specs=[
 {name:"sg10-escanear-factura",schemaName:"factura_escaneada",file:"factura.pdf",type:"factura",number:"PRUEBA-001",kg:20,total:104},
 {name:"sg10-gmail",schemaName:"factura_gmail",file:"abono.pdf",type:"abono",number:"AB-001",kg:-20,total:-104}
];
const requests=[
 ...orders.map(o=>({title:o.title,endpoint:"chat/completions",body:{...readingChatOptions(),max_completion_tokens:2048,response_format:{type:"json_object"},messages:[{role:"system",content:orderInstructions},{role:"user",content:[{type:"text",text:JSON.stringify({texto:o.texto,correcciones:[],cliente:null,totalFotos:o.images.length})},...o.images.flatMap((url,i)=>[{type:"text",text:"Foto actual "+(i+1)+" de "+o.images.length},{type:"image_url",image_url:{url,detail:"high"}}])]}]},check:r=>{assert.equal(r.choices?.[0]?.finish_reason,"stop");const rows=JSON.parse(r.choices[0].message.content).lineas;assert.deepEqual(rows.map(x=>x.cantidad),o.expected);}})),
 ...specs.map(s=>{const c=invoiceConfig(s.name);return {title:s.name+" "+s.type,endpoint:"responses",body:{...readingResponsesOptions(),max_output_tokens:2048,instructions:c.systemPrompt,input:[{role:"user",content:[{type:"input_file",filename:s.file,file_data:"data:application/pdf;base64,"+fixture(s.file).toString("base64")},{type:"input_text",text:"Extrae los datos fiscales visibles de la factura o el abono y responde en JSON."}]}],text:{format:{type:"json_schema",name:s.schemaName,strict:true,schema:c.invoiceSchema}}},check:r=>{assert.equal(r.status,"completed");const d=JSON.parse(r.output.flatMap(x=>x.content??[]).filter(x=>x.type==="output_text").map(x=>x.text).join(""));assert.equal(d.tipo,s.type);assert.equal(d.numero,s.number);assert.equal(d.total,s.total);assert.equal(d.lineas.length,1);assert.equal(d.lineas[0].kilos_netos,s.kg);if(s.type==="abono")assert.equal(d.numero_original,"PRUEBA-001");}};})
];
// Modo por defecto: comprobar construcción, no llamar a ninguna API.
if(process.env.SG_LUNA_SMOKE_APPROVED!=="1"){
  for(const r of requests)assert.equal(r.body.model,"gpt-6-luna");
  console.log("Preparadas 4 peticiones ficticias. Sin llamadas ni consumo de saldo.");
  process.exit(0);
}
const key=process.env.SG_LUNA_TEST_API_KEY;
if(!key)throw Error("Falta SG_LUNA_TEST_API_KEY de un proyecto de pruebas");
for(const r of requests){
  const res=await fetch("https://api.openai.com/v1/"+r.endpoint,{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(r.body),signal:AbortSignal.timeout(90_000)});
  if(!res.ok)throw Error(r.title+" HTTP "+res.status);
  const out=await res.json(); r.check(out);
  console.log("OK: "+r.title,JSON.stringify(out.usage??{}));
}
