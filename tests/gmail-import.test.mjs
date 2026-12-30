import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";

const source = stripTypeScriptTypes(readFileSync(new URL("../supabase/functions/sg10-gmail/index.ts",import.meta.url),"utf8")
  .replace(/^import .*$/gm,""),{mode:"transform"});
const json = body => ({ok:true,status:200,json:async()=>body});

// Runs the real function against an invented mailbox and database. Reading a PDF advances the clock by readMs.
async function run({doc, docs=null, readMs=1000, messages=["aaaaaaaaaaaa"], existing=null, pages=1, name=null, cached=[], sheets=null, labels=["INBOX"], gone=false, headers=[], staff=[], storageMode="missing", existingByHash=false}) {
  const batches=[], sheetRows=[], pageRows=[];
  let clock=1_800_000_000_000, handler, background=0;
  const rows=[], pending=[], done=[], cursor=[], limits=[], uploads=[], infos=[];
  const RealDate=Date;
  class FakeDate extends RealDate { constructor(...a){ a.length?super(...a):super(clock); } static now(){return clock;} }
  const from=table=>{
    let action="select", value, options; const filters={};
    const q={select(){return q;},eq(k,v){filters[k]=v;return q;},in(){return q;},gte(){return q;},lt(){return q;},
      order(){return q;},limit(){return q;},single(){return q;},maybeSingle(){return q;},
      upsert(v,o){action="upsert";value=v;options=o;return q;},insert(v){action="insert";value=v;return q;},
      update(v){action="update";value=v;return q;},delete(){action="delete";return q;},
      then(ok,no){return Promise.resolve(answer()).then(ok,no);}};
    function answer(){
      if(table==="sg_members")return {data:{user_id:"o"}};
      if(table==="sg10_gmail_cursor"){if(action==="update"&&"page_token" in value)cursor.push(value.page_token);return {data:{page_token:"page-1"}};}
      if(table==="sg10_gmail_messages"){if(action==="upsert")done.push(value.message_id);return {data:[]};}
      if(table==="sg10_gmail_pending"){if(action==="upsert")pending.push(value);return {data:[]};}
      if(table==="sg10_gmail_batches"){if(action==="upsert")batches.push(value);return {data:null};}
      if(table==="sg10_gmail_pages"){if(action==="upsert")pageRows.push(value);return {data:cached};}
      if(table==="sg10_purchase_sheets"){assert.equal(options?.onConflict,"workspace_id,message_id,client_key,day");sheetRows.push(value);return {error:null};}
      if(table==="sg10_sheet_senders")return {data:staff.includes(filters.email)?{email:filters.email}:null};
      if(table==="sg_clients")return {data:[{id:"c1",data:{name:"Cliente Prueba"}}]};
      if(action==="insert"){
        if(existing&&(!existing.numero||value.sg10_fiscal_key?.endsWith("|"+existing.numero.toLowerCase())))return {error:{code:"23505"}};
        rows.push(value);return {error:null};
      }
      if(filters.sg10_fiscal_key)return {data:{id:"x",invoice_data:existing,sg10_pdf_hash:existing?.hash}};
      return {data:existingByHash||rows.find(r=>r.sg10_pdf_hash===filters.sg10_pdf_hash)?{id:"x"}:null};
    }
    return q;
  };
  const stored=new Map();
  const pdfSize=Buffer.byteLength("%PDF-"+messages[0]);
  const db={from,rpc:async name=>({data:name==="sg10_take_gmail_import"?true:name==="sg_gmail_read_token"?"t":"c1"}),
    storage:{from:()=>({
      info:async path=>{
        infos.push(path);
        if(storageMode==="info-error")return {error:{statusCode:"503",message:"unavailable"}};
        if(stored.has(path))return {data:{size:stored.get(path)}};
        if(storageMode==="existing")return {data:{size:pdfSize}};
        if(storageMode==="damaged")return {data:{size:1}};
        return {error:{statusCode:"404",message:"Not found"}};
      },
      upload:async(path,bytes,options)=>{
        uploads.push({path,upsert:options.upsert,size:bytes.byteLength});
        if(storageMode==="upload-error")return {error:{statusCode:"503",message:"unavailable"}};
        if(storageMode==="race-missing")return {error:{statusCode:"409",message:"Duplicate"}};
        stored.set(path,bytes.byteLength);
        if(storageMode==="race")return {error:{statusCode:"409",message:"Duplicate"}};
        return {data:{path}};
      }
    })}};
  const fetch=async(url,options)=>{
    url=String(url);
    if(url.includes("oauth2"))return json({access_token:"t"});
    if(url.endsWith("/profile"))return json({emailAddress:"serranogagocopias@gmail.com"});
    if(url.includes("/messages?"))return json({messages:messages.map(id=>({id})),nextPageToken:"page-2"});
    if(url.includes("api.openai.com")){
      const limit=options.signal.ms; limits.push(limit); clock+=Math.min(readMs,limit);
      if(readMs>limit)throw Error("Signal timed out.");
      return json({status:"completed",output:[{content:[{type:"output_text",text:JSON.stringify(docs?docs[Number(Buffer.from(JSON.parse(options.body).input[0].content[0].file_data.split(",")[1],"base64").toString().split("#")[1])]:{documentos:1,...doc})}]}]});
    }
    const id=url.match(/messages\/(\w+)/)[1];
    if(gone)return {ok:false,status:404};
    return json({labelIds:labels,internalDate:String(clock),payload:{headers,parts:[{filename:name??id+".pdf",partId:"1",
      body:{size:20,data:Buffer.from("%PDF-"+id).toString("base64url")}}]}});
  };
  const Deno={env:{get:k=>k==="OPENAI_API_KEY"?"k":undefined},serve(fn){handler=fn;}};
  const quiet={...console,error(){}};
  new Function("Deno","fetch","authenticateWorker","Date","AbortSignal","EdgeRuntime","console","globalThis","countPages","extractPages","textCells","readSheets","sheetClient",source)(Deno,fetch,
    async()=>({db,context:{gmail_workspace:"w",gmail_owner:"o"},checkOnly:false}),FakeDate,{timeout:ms=>({ms})},
    null,quiet,{EdgeRuntime:{waitUntil(){background++;}}},async()=>pages,
    async(_,groups)=>groups.map(group=>new TextEncoder().encode("%PDF-#"+group.join("+"))),
    async()=>sheets?[[{x:0,right:9,y:0,text:"RELACION DE COMPRAS"}]]:[[]],()=>sheets,(_,clients)=>clients[0].id);
  const response=await handler(new Request("https://example.test",{method:"POST",body:"{}"}));
  return {status:response.status,rows,pending,done,cursor,limits,background,batches,sheetRows,pageRows,uploads,infos,elapsed:clock-1_800_000_000_000};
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

const page=(numero,extra={})=>({...invoice,numero,documentos:1,...extra});
test("a scan with several invoices is saved as one record per invoice",async()=>{
  const r=await run({name:"2951_261223235455_001.pdf",pages:4,docs:[page("A1"),page("B2",{total:null,base:null}),page("B2",{total:50,base:48}),{...page(null),tipo:"otro",lineas:[]}]});
  assert.deepEqual(r.rows.map(x=>x.invoice_data.numero),["A1","B2"]);
  assert.equal(r.rows[1].invoice_data.total,50); assert.equal(r.rows[1].invoice_data.lineas.length,2);
  assert.equal(new Set(r.rows.map(x=>x.sg10_pdf_hash)).size,2); assert.equal(r.batches.length,1); assert.equal(r.done.length,1);
});
test("an unfinished scan keeps the pages already read and is not closed",async()=>{
  const r=await run({name:"COPIAS 1.pdf",pages:12,readMs:60_000,docs:Array.from({length:12},(_,i)=>page("N"+i))});
  assert.ok(r.pageRows.length>0&&r.pageRows.length<12); assert.equal(r.rows.length,0); assert.equal(r.batches.length,0); assert.ok(r.pending.length);
  const rest=await run({name:"COPIAS 1.pdf",pages:12,docs:Array.from({length:12},(_,i)=>page("N"+i)),
    cached:Array.from({length:10},(_,i)=>({page:i,doc:page("N"+i)}))});
  assert.equal(rest.pageRows.length,2); assert.equal(rest.rows.length,12);
});
test("an invoice that already arrived in its own mail is not repeated by the scan",async()=>{
  const r=await run({name:"COPIAS 1.pdf",pages:2,docs:[page("A1"),page("B2")],existing:{...invoice,numero:"A1",hash:"other"}});
  assert.deepEqual(r.rows.map(x=>x.invoice_data.numero),["B2"]); assert.equal(r.batches.length,1);
});
test("the office's sheet is saved as a sheet, only from the sent mail",async()=>{
  const sheets=[{buyer:"CLIENTE",day:"2037-05-17",kg:10,commission:1,lines:[{n:1}]},{buyer:"CLIENTE P",day:"2037-05-17",kg:5,commission:.5,lines:[{n:1}]}];
  const r=await run({doc:invoice,sheets,labels:["SENT"]});
  assert.equal(r.rows.length,0); assert.equal(r.sheetRows.length,1); assert.equal(r.sheetRows[0].commission,1.5); assert.equal(r.sheetRows[0].lines.length,2);
  const other=await run({doc:invoice,sheets});
  assert.equal(other.sheetRows.length,0);
});
test("a message deleted from Gmail leaves the queue",async()=>{
  const r=await run({doc:invoice,gone:true}); assert.equal(r.pending.length,0);
});

test("a registered colleague's sheet is accepted only when Gmail verified the sender",async()=>{
  const sheets=[{buyer:"CLIENTE",day:"2037-05-17",kg:10,commission:1,lines:[{n:1}]}], staff=["ana@example.test"];
  const mail=(from,auth)=>[{name:"From",value:from},{name:"Authentication-Results",value:auth}];
  const good="mx.google.com; dkim=pass; dmarc=pass (p=NONE) header.from=example.test";
  const count=async headers=>(await run({doc:invoice,sheets,staff,headers})).sheetRows.length;
  assert.equal(await count(mail("Ana <Ana@example.test>",good)),1);
  assert.equal(await count(mail("Ana <ana@example.test>","mx.google.com; dmarc=fail")),0);
  assert.equal(await count(mail("Ana <ana@example.test>","evil.test; dmarc=pass")),0);
  assert.equal(await count(mail('"ana@example.test" <otro@example.test>',good)),0);
});

test("a stored PDF of matching size is not uploaded again",async()=>{
  const r=await run({doc:invoice,storageMode:"existing",existingByHash:true});
  assert.equal(r.infos.length,1); assert.equal(r.uploads.length,0);
  assert.equal(r.done.length,1); assert.equal(r.pending.length,0);
});
test("an existing invoice with no original repairs the missing file",async()=>{
  const r=await run({doc:invoice,existingByHash:true});
  assert.equal(r.uploads.length,1); assert.equal(r.uploads[0].upsert,false);
  assert.equal(r.rows.length,0); assert.equal(r.done.length,1);
});
test("a different stored size triggers a repair",async()=>{
  const r=await run({doc:invoice,storageMode:"damaged",existingByHash:true});
  assert.equal(r.uploads.length,1); assert.equal(r.uploads[0].upsert,true);
  assert.equal(r.done.length,1);
});
test("a simultaneous upload is accepted only after confirming the original",async()=>{
  const r=await run({doc:invoice,storageMode:"race"});
  assert.equal(r.infos.length,2); assert.equal(r.uploads[0].upsert,false);
  assert.equal(r.done.length,1); assert.equal(r.rows.length,1);
  const missing=await run({doc:invoice,storageMode:"race-missing"});
  assert.equal(missing.done.length,0); assert.ok(missing.pending.length);
});
test("metadata or upload errors leave the mail queued for retry",async()=>{
  for(const storageMode of ["info-error","upload-error"]){
    const r=await run({doc:invoice,storageMode});
    assert.equal(r.rows.length,0); assert.equal(r.done.length,0); assert.ok(r.pending.length);
  }
});
