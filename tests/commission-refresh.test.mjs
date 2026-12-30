import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../sg10/commissions.js",import.meta.url),"utf8");
const start=source.indexOf("  async function load(");
const end=source.indexOf("  function openDesk(",start);
assert.ok(start>=0&&end>start);

// Exercise the actual load implementation in isolation; all RPCs are synthetic.
function harness(){
  const calls=[];
  let account="workspace:user", day="2037-01-01";
  const api={rpc(name,args){let resolve;const promise=new Promise(r=>resolve=r);calls.push({name,args,resolve});return promise;}};
  const get = new Function("api", "context", `
    let report=null,seq=0;
    const panelOf=()=>({}),wire=()=>{},paint=()=>{},range=()=>({start:context.day(),end:context.day()});
    const keyOf=r=>context.account()+"|"+r.start+"|"+r.end;
    const connection=()=>({api,workspace:"workspace"});
    const mergeManual=()=>{};
    ${source.slice(start,end)}
    return {load,report:()=>report};
  `)(api,{account:()=>account,day:()=>day});
  const resolveTriplet=at=>{calls[at].resolve({data:{clients:[]}});calls[at+1].resolve({data:[]});calls[at+2].resolve({data:true});};
  return {...get,calls,resolveTriplet,setDay:v=>day=v,setAccount:v=>account=v};
}
test("double refresh of a loading range performs one RPC group",async()=>{
  const h=harness(),a=h.load(true),b=h.load(true);
  assert.equal(h.calls.length,3);h.resolveTriplet(0);await Promise.all([a,b]);
  assert.equal(h.report().loading,undefined);
  await h.load(false);assert.equal(h.calls.length,3);
});
test("a manual save can refresh after a calculation started, and old results cannot win",async()=>{
  const h=harness(),old=h.load(true),fresh=h.load(true,true);
  assert.equal(h.calls.length,6);h.resolveTriplet(3);await fresh;
  const report=h.report();h.resolveTriplet(0);await old;
  assert.equal(h.report(),report);
});
test("changing dates or accounts never reuses a different range",async()=>{
  const h=harness(),old=h.load();h.setDay("2037-01-02");const next=h.load();
  assert.equal(h.calls.length,6);h.resolveTriplet(3);await next;h.resolveTriplet(0);await old;
  assert.ok(h.report().key.endsWith("2037-01-02|2037-01-02"));
  h.setAccount("workspace:other");const other=h.load();assert.equal(h.calls.length,9);h.resolveTriplet(6);await other;
  assert.ok(h.report().key.startsWith("workspace:other"));
});
