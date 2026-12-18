const batchOrder = /^(?:portal|agu):[a-f0-9-]{36}:[a-f0-9-]{36}:\d+$/i;
const phrases = { nuevo_pedido: "Pedido nuevo", pedido_cliente: "Pedido nuevo" };

export function createOrderVoice(space, user, api) {
  const speech = window.speechSynthesis;
  const native = /SGCorredoresAndroid\//.test(navigator.userAgent);
  const key = "sg10_order_voice:" + space + ":" + user;
  let enabled = true, latestId, running=false, closed=false, generation=0, audio=null, ctx=null, controller=null;
  try { enabled = localStorage.getItem(key) !== "off"; } catch {}
  const heard = new Set(), queue = [];
  const visible = () => enabled && !closed && !document.hidden;
  function unlock() {
    if (closed) return;
    try {
      const Context=window.AudioContext||window.webkitAudioContext;
      if(Context && !ctx) ctx=new Context();
      if(ctx?.state==="suspended") void ctx.resume().catch(()=>{});
      speech?.resume();
    } catch {}
    void play();
  }
  document.addEventListener("pointerdown",unlock,{capture:true,passive:true});
  document.addEventListener("visibilitychange",unlock);
  async function tone(){
    try {
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return false;
      ctx ||= new Context();
      if(ctx.state==="suspended") await Promise.race([ctx.resume(),new Promise(resolve=>setTimeout(resolve,700))]);
      if(ctx.state!=="running")return false;
      const t=ctx.currentTime;
      for(const [offset,freq] of [[0,880],[0.23,1175]]) {
        const osc=ctx.createOscillator(), gain=ctx.createGain();
        osc.frequency.value=freq;gain.gain.setValueAtTime(0.001,t+offset);gain.gain.exponentialRampToValueAtTime(.22,t+offset+.03);gain.gain.exponentialRampToValueAtTime(.001,t+offset+.18);
        osc.connect(gain);gain.connect(ctx.destination);osc.start(t+offset);osc.stop(t+offset+.2);
      }
      return true;
    } catch {return false;}
  }
  function browserVoice(text){
    if(!speech||!window.SpeechSynthesisUtterance)return Promise.resolve(false);
    return new Promise(resolve=>{
      let done=false,timer;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);};
      const utterance=new SpeechSynthesisUtterance(text);utterance.lang="es-ES";
      const voices=speech.getVoices().filter(v=>/^es(?:-|_)/i.test(v.lang));
      const female=voices.find(v=>/elvira|helena|monica|mónica|paulina|lucia|lucía|laura|sabina|female|mujer/i.test(v.name));
      if(!female){finish(false);return;}
      utterance.voice=female;utterance.lang=female.lang;utterance.rate=0.93;utterance.pitch=0.97;
      timer=setTimeout(()=>{finish(false);try{speech.cancel();}catch{}},6500);
      utterance.onend=()=>finish(true);utterance.onerror=()=>finish(false);
      try{speech.resume();speech.speak(utterance);}catch{finish(false);}
    });
  }
  async function serverVoice(text, token){
    if(!api)return false;
    const abort=new AbortController();controller=abort;const timer=setTimeout(()=>abort.abort(),8000);
    let url;
    try{
      const {data:{session}}=await api.auth.getSession();
      if(!session?.access_token||token!==generation||!visible())return false;
      const response=await fetch("https://zyzcnosaavvcijsmcowq.supabase.co/functions/v1/sg-aguacatin-voz",{method:"POST",cache:"no-store",signal:abort.signal,headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token,"apikey":"sb_publishable_Kg1dzS7_ajGn_CfRxyFyeA_ZYlXQot7"},body:JSON.stringify({text,style:"notification"})});
      if(!response.ok)return false;
      const blob=await response.blob();if(token!==generation||!visible()||!blob.size)return false;
      url=URL.createObjectURL(blob);const player=new Audio(url);audio=player;
      return await new Promise(resolve=>{
        let done=false;const finish=ok=>{if(done)return;done=true;clearTimeout(watch);resolve(ok);};
        const watch=setTimeout(()=>{player.pause();finish(false);},10000);
        player.onended=()=>finish(true);player.onerror=()=>finish(false);
        player.play().catch(()=>finish(false));
      });
    }catch{return false;}finally{clearTimeout(timer);if(controller===abort)controller=null;if(url)URL.revokeObjectURL(url);audio=null;}
  }
  async function play(){
    if(running||!queue.length||!visible())return;
    if(!native&&navigator.userActivation?.hasBeenActive===false)return;
    running=true;const token=generation;
    try{
      while(queue.length&&visible()&&token===generation){
        const text=queue.shift();
        let ok=await serverVoice(text,token);
        if(!ok&&visible()&&token===generation)ok=await browserVoice(text);
        if(!ok&&visible()&&token===generation)await tone();
      }
    }finally{running=false;if(queue.length&&visible()&&token===generation)void play();}
  }
  function stop(){
    generation++;queue.length=0;controller?.abort();audio?.pause();try{speech?.cancel();}catch{}
  }
  return {
    enabled:()=>enabled,
    setEnabled(value){enabled=value;try{localStorage.setItem(key,value?"on":"off");}catch{}if(!value)stop();else unlock();},
    stop(){closed=true;stop();document.removeEventListener("pointerdown",unlock,true);document.removeEventListener("visibilitychange",unlock);void ctx?.close().catch(()=>{});},
    // Private messages: read aloud, or just a tone when voice is off.
    say(text){if(closed||document.hidden)return false;unlock();if(enabled){queue.push(text);void play();}else void tone();return true;},
    test(){if(!enabled)return false;unlock();queue.push("Avisos de SG Corredores.");void play();return true;},
    update(rows){
      const previous=latestId;latestId=Math.max(previous??0,...rows.map(row=>Number(row.id)||0));
      if(previous===undefined||!enabled)return;
      for(const row of [...rows].reverse()){
        if(Number(row.id)<=previous||!Object.hasOwn(phrases,row.kind))continue;
        const record=row.record_id??String(row.id);
        const id="order:"+(batchOrder.test(record)?record.slice(0,record.lastIndexOf(":")):record);
        if(heard.has(id))continue;heard.add(id);if(heard.size>200)heard.delete(heard.values().next().value);
        const name=row.client_name?.trim();queue.push(name?"Pedido nuevo. "+name:"Pedido nuevo.");
      }
      if(queue.length>30)queue.splice(0,queue.length-30);
      void play();
    }
  };
}
