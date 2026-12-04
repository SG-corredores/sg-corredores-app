import test from "node:test";
import assert from "node:assert/strict";

globalThis.window = {};
globalThis.document = {hidden:false, addEventListener(){}, removeEventListener(){}};
globalThis.location = {href:"https://example.test/Index.html"};
const {attachInbox} = await import("../sg10/common.js");
function harness() {
  const calls = [];
  const notices = [];
  let rows = [{id:1,kind:"nuevo_pedido"}];
  let realtime, tick, hold;
  const timer = globalThis.setInterval;
  globalThis.setInterval = fn => { tick = fn; return 0; };
  function query(table){
    let select, opts;
    const q={select(s,o){select=s;opts=o;return q;},eq(){return q;},gt(){return q;},
      order(){return q;},limit(){return q;},maybeSingle(){return q;},
      then(resolve,reject){
        calls.push([table,select,Boolean(opts?.head)]);
        const response = table==="sg10_notice_settings" ? {data:{read_through:0}} :
          opts?.head ? {count:rows.length} :
          {data:select==="id" ? rows.slice(0,1).map(({id})=>({id})) : [...rows]};
        const blocker=hold;
        hold=null;
        return Promise.resolve(blocker).then(()=>response).then(resolve,reject);
      }};
    return q;
  }
  const channel={on(_type,_filter,fn){realtime=fn;return channel;},subscribe(){return channel;}};
  const inbox=attachInbox({api:{channel:()=>channel,from:query,removeChannel(){}},
    space:"space",user:"user",button:{style:{},setAttribute(){}},panel:{querySelector(){return null;}},
    onOpen(){},onNew:event=>notices.push(event.id)});
  globalThis.setInterval=timer;
  return {inbox,calls,notices,tick,realtime,add(id){rows.unshift({id,kind:"nuevo_pedido"});},
    pause(){let end;hold=new Promise(resolve=>{end=resolve;});return end;}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test("idle staff polling reads just the most recent ID",async()=>{
  const h=harness();await settle();
  h.calls.length=0;h.tick();await settle();
  assert.deepEqual(h.calls,[["sg10_events","id",false]]);
  assert.deepEqual(h.notices,[]);
  h.inbox.close();
});

test("a missed live event is picked up and announced once by polling",async()=>{
  const h=harness();await settle();
  h.add(2);h.tick();await settle();
  h.realtime();await settle();
  assert.deepEqual(h.notices,[2]);
  h.inbox.close();
});

test("a realtime event during an idle probe queues a full refresh",async()=>{
  const h=harness();await settle();
  const release=h.pause();h.tick();await settle();
  h.add(2);h.realtime();release();await settle();
  assert.deepEqual(h.notices,[2]);
  h.inbox.close();
});

test("background polling does not contact the server",async()=>{
  const h=harness();await settle();
  document.hidden=true;h.calls.length=0;h.tick();await settle();
  document.hidden=false;
  assert.deepEqual(h.calls,[]);
  h.inbox.close();
});
