// Live voice call with Aguacatín (GPT-Live over WebRTC).
import { createTools, amountText } from "./aguacatin-tools.js?v=10.0.0-rc.179";
import { esc } from "./common.js?v=10.0.0-rc.179";

// The Android app keeps the call open with the screen off; a browser only gets a short grace period.
const NATIVE_CALL = /SGNativeLiveCall\/1/.test(navigator.userAgent), AWAY = 30_000;
const QUIET = 45_000, LIMIT = 15 * 60_000;
const VOICES = [["lino","Lino · España · Masculina"],["senda","Senda · España · Femenina"],["destello","Destello · México · Masculina"],["compas","Compás · Argentina · Masculina"],["hornero","Hornero · Argentina · Masculina"],["luciernaga","Luciérnaga · México · Femenina"],["calandria","Calandria · Argentina · Femenina"],["cedar","Cedar"],["echo","Echo"],["ash","Ash"],["verse","Verse"],["marin","Marin"]];
const DEFAULT_VOICE = "lino";
const voiceName = id => VOICES.find(v => v[0] === id)?.[1] || VOICES[0][1];
const css = `
#aguLive{position:fixed;inset:0;z-index:5000;display:flex;flex-direction:column;align-items:center;gap:12px;padding:calc(18px + env(safe-area-inset-top)) 18px calc(22px + env(safe-area-inset-bottom));background:radial-gradient(circle at 50% 28%,#1d6b45,#0c3524 70%);color:#fff;box-sizing:border-box;overflow:auto}
#aguLive .who{position:relative;flex:0 1 42vh;min-height:150px;display:flex;align-items:center;justify-content:center;width:100%}
#aguLive .who img{max-height:100%;max-width:62vw;height:42vh;object-fit:contain;filter:drop-shadow(0 8px 18px #0007)}
#aguLive .who::before{content:"";position:absolute;width:min(62vw,36vh);aspect-ratio:1;border-radius:50%;background:#7be08a33;transform:scale(var(--level,.75));transition:transform .12s linear}
#aguLive .state{margin:0;font-size:20px;font-weight:700;text-align:center}
#aguLive .said{margin:0;min-height:3em;max-width:34ch;text-align:center;font-size:17px;line-height:1.4;color:#d9f1df}
#aguLive .draft{width:100%;max-width:420px;box-sizing:border-box;background:#fffdf7;color:#183b27;border-radius:16px;padding:14px}
#aguLive .draft h3{margin:0 0 6px;font-size:18px}#aguLive .draft ul{margin:0 0 10px;padding-left:20px;font-size:16px;line-height:1.5}
#aguLive .draft div{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#aguLive button{min-height:48px;margin:0;border:0;border-radius:24px;font-size:16px;font-weight:700;padding:8px 18px}
#aguLive .draft .yes{background:#157a43;color:#fff}#aguLive .draft .no{background:#e9eee9;color:#183b27}
#aguLive .bar{margin-top:auto;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap}
#aguLive .bar button{background:#ffffff24;color:#fff}#aguLive .bar .hang{background:#d33a2f;min-width:130px}
#aguLive [hidden]{display:none!important}
#aguVoiceDialog{position:fixed;inset:0;z-index:4999;background:#092d20bb;display:grid;place-items:center;padding:16px;box-sizing:border-box}
#aguVoiceDialog .voice-card{width:min(100%,440px);max-height:85vh;overflow:auto;background:#fff;color:#173b29;border-radius:20px;padding:20px;box-sizing:border-box;box-shadow:0 12px 40px #0005}
#aguVoiceDialog h2{margin:0 0 8px}#aguVoiceDialog p{margin:8px 0;line-height:1.45}
#aguVoiceDialog select{width:100%;min-height:48px;font-size:16px;padding:10px;border:1px solid #a9c5b2;border-radius:10px;background:#fff;color:#173b29}
#aguVoiceDialog .voice-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
#aguVoiceDialog button{min-height:48px;border:0;border-radius:12px;font-size:16px;font-weight:700;padding:8px;color:#153a25;background:#edf3ee}
#aguVoiceDialog button[data-save]{background:#157a43;color:#fff}
#aguVoiceDialog button[data-close]{width:100%;margin-top:8px}
#aguVoiceDialog [role=status]{min-height:1.5em;color:#356448}`;

export function installLive({ connection, data, sync, saved, openClassic }) {
  let call = null;
  const voiceFallback = new Map();
  const preferenceKey = () => "sg10-agu-live-voice:" + (connection().user?.id || "owner") + ":" + (connection().workspace || "");
  function selectedVoice() {
    try {
      const value = localStorage.getItem(preferenceKey()) || voiceFallback.get(preferenceKey()) || DEFAULT_VOICE;
      return VOICES.some(v => v[0] === value) ? value : DEFAULT_VOICE;
    } catch { return voiceFallback.get(preferenceKey()) || DEFAULT_VOICE; }
  }
  function saveVoice(voice) {
    voiceFallback.set(preferenceKey(),voice);
    try { localStorage.setItem(preferenceKey(),voice); return true; } catch { return false; }
  }
  function ensureStyle() {
    if (!document.getElementById("agu-live-style")) document.head.append(Object.assign(document.createElement("style"),{id:"agu-live-style",textContent:css}));
  }
  function showSettings() {
    if (call || document.getElementById("aguVoiceDialog")) return;
    ensureStyle();
    const modal = document.createElement("section");
    modal.id = "aguVoiceDialog"; modal.setAttribute("role","dialog"); modal.setAttribute("aria-modal","true"); modal.setAttribute("aria-label","Voz de Aguacatín");
    modal.innerHTML = '<div class="voice-card"><h2>Voz de Aguacatín</h2><p>Elige la voz GPT en directo. Puedes escuchar una muestra antes de guardarla.</p>'
      + '<label for="aguVoiceSelect">Voz</label><select id="aguVoiceSelect"></select><p role="status"></p>'
      + '<div class="voice-actions"><button type="button" data-preview>▶ Escuchar</button><button type="button" data-save>Guardar voz</button></div><button type="button" data-close>Volver</button></div>';
    const select = modal.querySelector("select"), status = modal.querySelector("[role=status]");
    for (const [id,label] of VOICES) select.add(new Option(label,id));
    select.value = selectedVoice();
    status.textContent = "Actual: " + voiceName(select.value);
    modal.querySelector("[data-preview]").onclick = () => { if (!call) start({preview:true,voice:select.value}); };
    modal.querySelector("[data-save]").onclick = () => { const stored = saveVoice(select.value); status.textContent = (stored ? "Voz guardada: " : "Voz elegida para esta sesión: ") + voiceName(select.value); };
    modal.querySelector("[data-close]").onclick = () => modal.remove();
    document.body.append(modal);
    select.focus();
  }

  function start({preview=false,voice=selectedVoice()} = {}) {
    if (call) return;
    if (preview) window.sgVoiceInterrupt?.();
    const { api, workspace, level: access = "employee" } = connection(), account = connection().user?.id;
    ensureStyle();
    const view = document.createElement("section");
    view.id = "aguLive"; view.setAttribute("role","dialog"); view.setAttribute("aria-modal","true"); view.setAttribute("aria-label","Hablar con Aguacatín");
    view.innerHTML = '<div class="who"><img alt="" src="./sg10/aguacatin.png"></div><p class="state" role="status">Conectando…</p><p class="said"></p>'
      + '<div class="draft" hidden></div><div class="bar"><button type="button" data-mute aria-pressed="false">Silenciar</button>'
      + '<button type="button" class="hang">' + (preview ? "Cerrar muestra" : "Colgar") + '</button><button type="button" data-write>Escribir</button><button type="button" data-settings>Voces</button></div>';
    if (access === "employee") view.querySelector("[data-settings]").hidden = true;
    if (preview) { view.querySelector("[data-mute]").hidden = true; view.querySelector("[data-write]").hidden = true; view.querySelector("[data-settings]").hidden = true; }
    document.body.append(view);
    const at = selector => view.querySelector(selector);
    const state = text => { at(".state").textContent = text; };
    const me = call = { closed: false };
    let peer, channel, mic, audio, meter, silentCtx, oscillator, raf, quiet, limit, away, screenLock, ready = false, caption = "", captionAt = 0;
    const active = () => call === me && !me.closed;
    const send = event => { if (channel?.readyState === "open") channel.send(JSON.stringify(event)); };
    const stillHere = () => { clearTimeout(quiet); quiet = setTimeout(() => finish(preview ? "" : "He colgado porque llevábamos un rato en silencio."),preview ? 9000 : QUIET); };

    const ask = async query => { const { data: result, error } = await query; if (error) throw Error("No he podido consultarlo ahora."); return result; };
    // After saving, the lists refresh in the background so the answer does not wait for them.
    let fresh = Promise.resolve();
    const tools = createTools({ ...data, level: access, onScreen: () => !document.hidden,
      market: query => data.market(query),
      commissions: (from,to) => ask(api.rpc("sg10_commission_report",{space:workspace,from_day:from,to_day:to})),
      async invoices(from,to) {
        const rows = await ask(api.from("sg_invoices").select("invoice_number,customer_name,fecha:invoice_data->>fecha,total:invoice_data->>total,proveedor:invoice_data->>proveedor")
          .eq("workspace_id",workspace).gte("invoice_data->>fecha",from).lte("invoice_data->>fecha",to).order("created_at",{ascending:false}).limit(1000));
        return rows.map(row => ({ number: row.invoice_number, client: row.customer_name, date: row.fecha, total: row.total, supplier: row.proveedor || "" }));
      },
      health: () => ask(api.rpc("sg10_app_health",{space:workspace})),
      improvements: () => ask(api.from("sg10_improvements").select("body,created_at").eq("workspace_id",workspace).eq("done",false).order("created_at").limit(40)),
      addImprovement: body => ask(api.from("sg10_improvements").insert({workspace_id:workspace,body})),
      async created(from,to) {
        const rows = [];
        // The server returns at most 1000 rows at a time.
        for (let start = 0; start < 5000; start += 1000) {
          const page = await ask(api.from("sg10_order_audit").select("id,order_id,actor_name,created_at").eq("workspace_id",workspace).eq("field","Pedido creado")
            .gte("created_at",from).lt("created_at",to).order("created_at",{ascending:false}).order("id",{ascending:false}).range(start,start + 999));
          rows.push(...page);
          if (page.length < 1000) break;
        }
        return rows.map(row => ({ order: row.order_id, by: row.actor_name, at: row.created_at }));
      },
      learn: item => ask(api.rpc("sg10_agu_learn",{space:workspace,items:[item]})),
      formats: () => ask(api.from("sg10_manual_pallet_formats").select("product,unit,base,capacity").eq("workspace_id",workspace).limit(1000)),
      async addFormat(item) {
        const { error } = await api.from("sg10_manual_pallet_formats").insert({ workspace_id: workspace, ...item });
        if (error && error.code !== "23505") throw Error(error.code === "42501" ? "No tienes permiso para apuntar formatos." : "No he podido apuntarlo ahora.");
      },
      forget: said => ask(api.rpc("sg10_agu_forget",{space:workspace,said})),
      learned: () => ask(api.from("sg10_agu_memory").select("heard,means,kind").eq("workspace_id",workspace).order("updated_at",{ascending:false}).limit(60)),
      async update(row) {
        const now = connection();
        if (now.user?.id !== account || now.workspace !== workspace) throw Error("La sesión ha cambiado.");
        await data.update(row);
        await sync().catch(() => {});
      },
      async buy(request,items) {
        const now = connection();
        if (now.user?.id !== account || now.workspace !== workspace) throw Error("La sesión ha cambiado.");
        const { error } = await now.api.rpc("sg10_buy_lines",{space:workspace,request,items});
        if (error) throw Error(error.message);
        await sync().catch(() => {});
      },
      async store(request,lines) {
        const now = connection();
        if (now.user?.id !== account || now.workspace !== workspace) throw Error("La sesión ha cambiado.");
        const { error } = await now.api.rpc("sg10_staff_order",{space:workspace,request,lines});
        if (error) throw Error(error.message);
        fresh = Promise.resolve(sync()).catch(() => {});
      },
      async people() {
        const { data: list, error } = await api.rpc("sg10_message_people",{space:workspace});
        if (error) throw Error("No he podido consultar el equipo.");
        return list;
      },
      async messages() {
        const { data: rows, error } = await api.from("sg10_staff_messages").select("sender,recipient,body,created_at,read_at").order("created_at",{ascending:false}).limit(12);
        if (error) throw Error("No he podido mirar los recados.");
        return rows.map(row => ({ mine: row.sender === account, name: data.names(row.sender === account ? row.recipient : row.sender) || "un empleado", body: row.body, read: Boolean(row.read_at),
          when: new Date(row.created_at).toLocaleString("es-ES",{timeZone:"Europe/Madrid",weekday:"long",hour:"2-digit",minute:"2-digit"}) }));
      },
      async sendMessage(request,to,text) {
        const now = connection();
        if (now.user?.id !== account || now.workspace !== workspace) throw Error("La sesión ha cambiado.");
        const { data: result, error } = await now.api.rpc("sg10_send_staff_message",{space:workspace,to_user:to,message:text,request});
        if (error) throw Error(error.message);
        return result;
      },
      onDraft(draft, done) {
        const box = at(".draft");
        box.hidden = !draft;
        if (done) { state(done.kind === "recado" ? "✓ Recado enviado a " + done.person.name : done.kind === "cambio" ? "✓ Cambio guardado" : done.kind === "compra" ? "✓ Compra de " + done.client + " apuntada" : "✓ Pedido de " + done.client + " guardado"); if (done.kind !== "recado") void fresh.then(() => saved(done)); }
        if (!draft) { box.replaceChildren(); return; }
        const message = draft.kind === "recado", change = draft.kind === "cambio", buying = draft.kind === "compra";
        box.innerHTML = buying ? "<h3>" + esc(draft.client) + " · " + esc(draft.date.split("-").reverse().join("/")) + "</h3><ul>" + draft.lines.map(line => "<li><b>" + esc(line.name) + "</b>: " + esc(line.text) + "</li>").join("") + "</ul>"
          + draft.notes.map(note => "<p>⚠ " + esc(note.replace(/\. (?:Dilo tal cual en el resumen|Pregunta cuál es)\.$/,".")) + "</p>").join("") + '<div><button type="button" class="no">No apuntar</button><button type="button" class="yes">Apuntar</button></div>' : change ? "<h3>" + esc(draft.client) + " · " + esc(draft.date.split("-").reverse().join("/")) + '</h3><ul><li>Antes: ' + esc(draft.before) + "</li><li><b>" + (draft.cancel ? "Se anula" : "Ahora: " + esc(draft.after)) + '</b></li></ul><div><button type="button" class="no">No cambiar</button><button type="button" class="yes">' + (draft.cancel ? "Anular" : "Cambiar") + "</button></div>" : message ? "<h3>Recado para " + esc(draft.person.name) + '</h3><p style="font-size:18px;margin:0 0 12px">' + esc(draft.text)
          + '</p><div><button type="button" class="no">No enviar</button><button type="button" class="yes">Enviar</button></div>' : "<h3>" + esc(draft.client) + " · " + esc(draft.date.split("-").reverse().join("/")) + "</h3><ul>" + draft.lines.map(line =>
          "<li>" + esc(amountText(line.boxes,line.quantityUnit) + " · " + line.product + (line.price !== null ? " · " + String(line.price).replace(".",",") + " €/" + line.priceUnit : "")
            + (line.supplier ? " · " + line.supplier : "")) + "</li>").join("") + "</ul>" + (draft.notes || []).map(note => "<p>⚠ " + esc(note) + "</p>").join("") + '<div><button type="button" class="no">No guardar</button><button type="button" class="yes">Guardar</button></div>';
        box.querySelector(".no").onclick = () => { tools.discard(); tell("El usuario ha descartado el borrador en la pantalla. No se ha guardado ni enviado."); };
        box.querySelector(".yes").onclick = async event => {
          event.target.disabled = true;
          try { await tools.tapSave(); tell(buying ? "El usuario ha pulsado el botón y la compra ya está apuntada. No la apuntes otra vez." : change ? "El usuario ha pulsado el botón y el cambio ya está guardado. No lo guardes otra vez." : message ? "El usuario ha pulsado Enviar y el recado ya está enviado. No lo envíes otra vez." : "El usuario ha pulsado Guardar y el pedido ya está guardado. No lo guardes otra vez."); }
          catch (error) { event.target.disabled = false; state(error.message); }
        };
      },
    });
    const tell = content => send({type:"session.thinking.append",event_id:crypto.randomUUID(),delegation_id:null,content});

    me.notify = text => {
      if (preview || !ready || channel?.readyState !== "open") return false;
      stillHere();
      send({type:"session.commentary.append",event_id:crypto.randomUUID(),delegation_id:null,content:"Acaba de llegar un recado; léeselo al usuario tal cual: «" + text.slice(0,600) + "»"});
      return true;
    };

    // What was said in this call, kept only until it ends. Aguacatín then reviews it to learn how the team talks.
    const log = [];
    const note = (who, text) => { const last = log.at(-1); if (last?.who === who && who !== "Sistema") last.text += text; else log.push({who,text}); };
    function review() {
      if (preview || access === "employee" || log.filter(item => item.who === "Persona").length < 2) return;
      const text = log.map(item => item.who + ": " + item.text.trim()).join("\n").slice(-12_000);
      api.functions.invoke("sg10-aguacatin-live",{body:{workspace,review:text}}).catch(() => {});
    }

    // One turn of the backend: answer every call, then let it continue.
    const turns = new Map();
    const turn = id => { if (!turns.has(id)) turns.set(id,{calls:0,answered:0,done:false,resumed:false}); return turns.get(id); };
    function resume(id) {
      const now = turn(id);
      if (!now.calls || now.answered < now.calls || !now.done || now.resumed || !active()) return;
      now.resumed = true;
      send({type:"response.create",event_id:crypto.randomUUID()});
    }
    let current = "";
    async function backend(event) {
      if (event.type === "response.created") { current = event.response?.id || current; return; }
      const id = event.response_id || event.response?.id || current;
      if (event.type === "response.output_item.done" && event.item?.type === "function_call") {
        const now = turn(id);
        now.calls++;
        state("Mirando…");
        // Anything that reads the lists waits for the last save to be in them.
        if (!["preparar_pedido","guardar_pedido"].includes(event.item.name)) await fresh;
        const output = await tools.run(event.item.name,event.item.arguments);
        note("Sistema",(event.item.name + " " + (event.item.arguments || "")).slice(0,500) + (output?.error ? " → " + output.error : " → bien"));
        if (!active()) return;
        send({type:"response.item.create",event_id:crypto.randomUUID(),item:{type:"function_call_output",call_id:event.item.call_id,output:JSON.stringify(output)}});
        now.answered++;
        resume(id);
      } else if (["response.completed","response.done"].includes(event.type)) { turn(id).done = true; resume(id); }
    }
    function receive({ data: raw }) {
      let event;
      try { event = JSON.parse(raw); } catch { return; }
      if (!active()) return;
      if (event.type === "session.started") { ready = true; state(preview ? "Muestra de " + voiceName(voice) : "Te escucho"); if (!preview) stillHere(); }
      else if (event.type === "session.input_transcript.delta") {
        note("Persona",event.delta || ""); tools.hear(event.delta || "",event.start_ms,event.end_ms); stillHere(); state("Te escucho"); caption = "";
      } else if (event.type === "session.output_transcript.delta") {
        note("Aguacatín",event.delta || ""); stillHere(); state(preview ? "Muestra de " + voiceName(voice) : "Aguacatín");
        if (Date.now() - captionAt > 2500) caption = "";
        captionAt = Date.now(); caption = (caption + (event.delta || "")).slice(-220); at(".said").textContent = caption.trim();
      } else if (event.type === "response.event" && !preview) void backend(event.event || {});
      else if (event.type === "session.closed") finish(event.reason === "close_requested" ? "" : "La llamada ha terminado.");
      else if (event.type === "error") console.warn("Aguacatín en directo",event.error?.code,event.error?.message);
    }

    function release() {
      cancelAnimationFrame(raf); clearTimeout(quiet); clearTimeout(limit); clearTimeout(away);
      screenLock?.release().catch(() => {}); screenLock = null;
      if (me.native) { me.native = false; location.href = "./native-live-call?active=0"; }
      if (window.sgLiveHangUp === hangUp) delete window.sgLiveHangUp;
      mic?.getTracks().forEach(track => track.stop());
      try { oscillator?.stop(); } catch {}
      silentCtx?.close().catch(() => {});
      meter?.close().catch(() => {});
      if (audio) { audio.pause(); audio.srcObject = null; }
      document.removeEventListener("visibilitychange",hidden);
    }
    function finish(message) {
      if (me.closed) return;
      send({type:"session.close"});
      me.closed = true; call = null;
      release();
      review();
      // Leave a moment for the close request to go out.
      setTimeout(() => { try { channel?.close(); peer?.close(); } catch {} },800);
      if (!message) { view.remove(); return; }
      state(message); at(".said").textContent = ""; at(".draft").hidden = true;
      if (preview) { at(".hang").textContent = "Volver"; at(".hang").onclick = () => view.remove(); return; }
      at("[data-mute]").textContent = "Volver a llamar"; at("[data-mute]").onclick = () => { view.remove(); start(); };
      at(".hang").textContent = "Cerrar"; at(".hang").onclick = () => view.remove();
    }
    const hangUp = () => finish("");
    const keepScreenOn = async () => {
      if (me.native || document.hidden || !active()) return;
      try {
        const lock = await navigator.wakeLock?.request("screen");
        if (active() && !screenLock) { screenLock = lock; lock?.addEventListener("release",() => { if (screenLock === lock) screenLock = null; }); }
        else lock?.release().catch(() => {});
      } catch {}
    };
    const hidden = () => {
      clearTimeout(away);
      if (!document.hidden) { void keepScreenOn(); return; }
      if (preview) finish("");
      else if (!me.native) away = setTimeout(() => finish("He colgado porque la app llevaba un rato cerrada."),AWAY);
    };
    document.addEventListener("visibilitychange",hidden);
    at(".hang").onclick = () => finish("");
    at("[data-write]").onclick = () => { if (me.closed) view.remove(); else finish(""); openClassic(); };
    at("[data-settings]").onclick = () => { if (me.closed) view.remove(); else finish(""); showSettings(); };
    at("[data-mute]").onclick = event => {
      const track = mic?.getAudioTracks()[0];
      if (!track) return;
      track.enabled = !track.enabled;
      event.target.setAttribute("aria-pressed",String(!track.enabled));
      event.target.textContent = track.enabled ? "Silenciar" : "Activar micro";
      state(track.enabled ? "Te escucho" : "Micrófono silenciado");
    };

    function level(stream) {
      try {
        meter = new AudioContext();
        const reader = meter.createAnalyser(); reader.fftSize = 256;
        meter.createMediaStreamSource(stream).connect(reader);
        const values = new Uint8Array(reader.frequencyBinCount);
        const paint = () => { reader.getByteFrequencyData(values); at(".who").style.setProperty("--level",(0.75 + Math.min(.55,values.reduce((a,b) => a+b,0) / values.length / 130)).toFixed(2)); raf = requestAnimationFrame(paint); };
        paint();
      } catch {}
    }
    (async () => {
      try {
        if (!window.RTCPeerConnection || (!preview && !navigator.mediaDevices?.getUserMedia)) throw Error("Este móvil no permite la voz en directo.");
        if (preview) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) throw Error("Este móvil no permite escuchar la muestra.");
          silentCtx = new AudioCtx();
          const dest = silentCtx.createMediaStreamDestination(), gain = silentCtx.createGain();
          gain.gain.value = 0; oscillator = silentCtx.createOscillator(); oscillator.connect(gain); gain.connect(dest);
          oscillator.start(); await silentCtx.resume(); mic = dest.stream;
        } else mic = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
        if (!active()) return release();
        if (NATIVE_CALL && !preview) { me.native = true; window.sgLiveHangUp = hangUp; location.href = "./native-live-call?active=1"; }
        else void keepScreenOn();
        peer = new RTCPeerConnection();
        for (const track of mic.getAudioTracks()) peer.addTrack(track,mic);
        peer.ontrack = ({ streams:[stream], track }) => {
          if (!active()) return;
          const sound = stream || new MediaStream([track]);
          audio = new Audio(); audio.autoplay = true; audio.srcObject = sound; audio.play().catch(() => {
            if (!preview || !active()) return;
            const play = at("[data-mute]"); play.hidden = false; play.textContent = "Reproducir";
            play.onclick = () => audio.play().then(() => { play.hidden = true; }).catch(() => state("El móvil ha bloqueado el audio."));
          }); level(sound);
        };
        peer.onconnectionstatechange = () => { if (["failed","closed"].includes(peer.connectionState) && active()) finish("Se ha cortado la conexión."); };
        channel = peer.createDataChannel("oai-events");
        channel.onmessage = receive;
        await peer.setLocalDescription(await peer.createOffer());
        await new Promise(done => {
          if (peer.iceGatheringState === "complete") return done();
          const timer = setTimeout(done,4000);
          peer.addEventListener("icegatheringstatechange",() => { if (peer.iceGatheringState === "complete") { clearTimeout(timer); done(); } });
        });
        if (!active()) return release();
        const { data: answer, error } = await api.functions.invoke("sg10-aguacatin-live",{body:{workspace,sdp:peer.localDescription.sdp,voice,preview}});
        if (error) {
          const detail = await error.context?.json?.().catch(() => null);
          throw Error(detail?.error || "No se pudo abrir la voz en directo.");
        }
        if (!active()) return release();
        await peer.setRemoteDescription({type:"answer",sdp:answer.sdp});
        limit = setTimeout(() => finish(preview ? (caption ? "" : "No se ha podido reproducir la muestra. Prueba otra vez.") : "Se ha acabado el tiempo de la llamada. Vuelve a llamar si me necesitas."),preview ? 25_000 : access === "employee" ? 5 * 60_000 : LIMIT);
        setTimeout(() => { if (active() && !ready) finish("No he conseguido conectar. Prueba otra vez."); },15_000);
      } catch (error) {
        finish(error?.name === "NotAllowedError" ? "Necesito permiso para usar el micrófono." : error?.name === "NotReadableError" ? (/SGCorredoresAndroid/.test(navigator.userAgent) ? "No puedo abrir el micrófono. Actualiza la app de Android en Ajustes; si ya está al día, cierra la que lo esté usando." : "Otra aplicación está usando el micrófono.") : error?.message || "No se pudo conectar.");
      }
    })();
  }
  return { start, showSettings, selectedVoice, active: () => Boolean(call), notify: text => Boolean(call?.notify?.(text)) };
}
