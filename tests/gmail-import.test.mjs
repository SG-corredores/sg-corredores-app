import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";

const source = stripTypeScriptTypes(readFileSync(new URL("../supabase/functions/sg10-gmail/index.ts",import.meta.url),"utf8")
  .replace(/^import .*$/m,""),{mode:"transform"});
const json = body => ({ok:true,status:200,json:async()=>body});

// Runs the real function against an invented mailbox and database. Reading a PDF advances the clock by readMs.
async function run({doc, readMs=1000, messages=["aaaaaaaaaaaa"], existing=null}) {
  let clock=1_800_000_000_000, handler, background=0;
  const rows=[], pending=[], done=[], cursor=[], limits=[];
  const RealDate=Date;
  class FakeDate extends RealDate { constructor(...a){ a.length?super(...a):super(clock); } static now(){return clock;} }
  const from=table=>{
    let action="select", value; const filters={};
    const q={select(){return q;},eq(k,v){filters[k]=v;return q;},in(){return q;},gte(){return q;},lt(){return q;},
      order(){return q;},limit(){return q;},single(){return q;},maybeSingle(){return q;},
      upsert(v){action="upsert";value=v;return q;},insert(v){action="insert";value=v;return q;},
      update(v){action="update";value=v;return q;},delete(){action="delete";return q;},
      then(ok,no){return Promise.resolve(answer()).then(ok,no);}};
    function answer(){
      if(table==="sg_members")return {data:{user_id:"o"}};
      if(table==="sg10_gmail_cursor"){if(action==="update"&&"page_token" in value)cursor.push(value.page_token);return {data:{page_token:"page-1"}};}
      if(table==="sg10_gmail_messages"){if(action==="upsert")done.push(value.message_id);return {data:[]};}
      if(table==="sg10_gmail_pending"){if(action==="upsert")pending.push(value);return {data:[]};}
      if(action==="insert"){
        if(existing)return {error:{code:"23505"}};
        rows.push(value);return {error:null};
      }
      if(filters.sg10_fiscal_key)return {data:{id:"x",invoice_data:existing}};
      return {data:rows.find(r=>r.sg10_pdf_hash===filters.sg10_pdf_hash)?{id:"x"}:null};
    }
    return q;
  };
  const db={from,rpc:async name=>({data:name==="sg10_take_gmail_import"?true:name==="sg_gmail_read_token"?"t":"c1"}),
    storage:{from:()=>({upload:async()=>({})})}};
  const fetch=async(url,options)=>{
    url=String(url);
    if(url.includes("oauth2"))return json({access_token:"t"});
    if(url.endsWith("/profile"))return json({emailAddress:"serranogagocopias@gmail.com"});
    if(url.includes("/messages?"))return json({messages:messages.map(id=>({id})),nextPageToken:"page-2"});
    if(url.includes("api.openai.com")){
      const limit=options.signal.ms; limits.push(limit); clock+=Math.min(readMs,limit);
      if(readMs>limit)throw Error("Signal timed out.");
      return json({status:"completed",output:[{content:[{type:"output_text",text:JSON.stringify(doc)}]}]});
    }
    const id=url.match(/messages\/(\w+)/)[1];
    return json({internalDate:String(clock),payload:{headers:[],parts:[{filename:id+".pdf",partId:"1",
      body:{size:20,data:Buffer.from("%PDF-"+id).toString("base64url")}}]}});
  };
  const Deno={env:{get:k=>k==="OPENAI_API_KEY"?"k":undefined},serve(fn){handler=fn;}};
  const quiet={...console,error(){}};
  new Function("Deno","fetch","authenticateWorker","Date","AbortSignal","EdgeRuntime","console","globalThis",source)(Deno,fetch,
    async()=>({db,context:{gmail_workspace:"w",gmail_owner:"o"},checkOnly:false}),FakeDate,{timeout:ms=>({ms})},
    null,quiet,{EdgeRuntime:{waitUntil(){background++;}}});
  const response=await handler(new Request("https://example.test",{method:"POST",body:"{}"}));
  return {status:response.status,rows,pending,done,cursor,limits,background,elapsed:clock-1_800_000_000_000};
}
const invoice={tipo:"factura",proveedor:"Asentador Inventado S.L.",cif_proveedor:"B12345678",cliente:"Cliente",cif_cliente:"B87654321",
  numero:"F1",fecha:"2037-05-17",base:100,total:104,lineas:[{producto:"Tomate",bultos:5,kilos_netos:20,precio:5,importe:100}]};
const credit={...invoice,base:-100,total:-104};

test("a normal invoice stays an invoice",async()=>{
  const r=await run({doc:invoice});
  assert.equal(r.status,200); assert.equal(r.rows[0].invoice_data.tipo,"factura"); assert.equal(r.done.length,1); assert.equal(r.background,1);
});
test("a negative invoice is saved as a credit note",async()=>{
  assert.equal((await run({doc:credit})).rows[0].invoice_data.tipo,"abono");
});
test("a resent credit note matches the copy saved earlier as an invoice",async()=>{
  const r=await run({doc:credit,existing:credit});
  assert.equal(r.pending.length,0); assert.equal(r.done.length,1);
});
test("a PDF that needs 60 seconds is read",async()=>{
  const r=await run({doc:invoice,readMs:60_000});
  assert.equal(r.rows.length,1); assert.equal(r.pending.length,0);
});
test("slow PDFs never outlast the lease and unstarted mail stays queued",async()=>{
  const r=await run({doc:invoice,readMs:500_000,messages:["aaaaaaaaaaaa","bbbbbbbbbbbb","cccccccccccc"]});
  assert.ok(r.elapsed<160_000); assert.deepEqual(r.limits,[75_000,60_000]);
  assert.deepEqual(r.cursor,["page-1"]); assert.equal(r.done.length,0);
});
