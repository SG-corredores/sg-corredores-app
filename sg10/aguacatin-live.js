// Live voice call with Aguacatín (GPT-Live over WebRTC). Owner only for now.
import { createTools, amountText } from "./aguacatin-tools.js?v=10.0.0-rc.150";
import { esc } from "./common.js?v=10.0.0-rc.150";

const QUIET = 45_000, LIMIT = 15 * 60_000;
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
#aguLive [hidden]{display:none!important}`;

export function installLive({ connection, data, sync, saved, openClassic }) {
  let call = null;

  function start() {
    if (call) return;
    const { api, workspace } = connection(), account = connection().user?.id;
    if (!document.getElementById("agu-live-style")) document.head.append(Object.assign(document.createElement("style"),{id:"agu-live-style",textContent:css}));
    const view = document.createElement("section");
    view.id = "aguLive"; view.setAttribute("role","dialog"); view.setAttribute("aria-modal","true"); view.setAttribute("aria-label","Hablar con Aguacatín");
    view.innerHTML = '<div class="who"><img alt="" src="./sg10/aguacatin.png"></div><p class="state" role="status">Conectando…</p><p class="said"></p>'
      + '<div class="draft" hidden></div><div class="bar"><button type="button" data-mute aria-pressed="false">Silenciar</button>'
      + '<button type="button" class="hang">Colgar</button><button type="button" data-write>Escribir</button></div>';
    document.body.append(view);
    const at = selector => view.querySelector(selector);
    const state = text => { at(".state").textContent = text; };
    const me = call = { closed: false };
    let peer, channel, mic, audio, meter, raf, quiet, limit, ready = false, caption = "", captionAt = 0;
    const active = () => call === me && !me.closed;
    const send = event => { if (channel?.readyState === "open") channel.send(JSON.stringify(event)); };
    const stillHere = () => { clearTimeout(quiet); quiet = setTimeout(() => finish("He colgado porque llevábamos un rato en silencio."),QUIET); };

    const tools = createTools({ ...data,
      async store(request,lines) {
        const now = connection();
        if (now.user?.id !== account || now.workspace !== workspace) throw Error("La sesión ha cambiado.");
        const { error } = await now.api.rpc("sg10_staff_order",{space:workspace,request,lines});
        if (error) throw Error(error.message);
        await sync().catch(() => {});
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
        if (done) { state(done.kind === "recado" ? "✓ Recado enviado a " + done.person.name : "✓ Pedido de " + done.client + " guardado"); if (done.kind === "pedido") saved(done); }
        if (!draft) { box.replaceChildren(); return; }
        const message = draft.kind === "recado";
        box.innerHTML = message ? "<h3>Recado para " + esc(draft.person.name) + '</h3><p style="font-size:18px;margin:0 0 12px">' + esc(draft.text)
          + '</p><div><button type="button" class="no">No enviar</button><button type="button" class="yes">Enviar</button></div>' : "<h3>" + esc(draft.client) + " · " + esc(draft.date.split("-").reverse().join("/")) + "</h3><ul>" + draft.lines.map(line =>
          "<li>" + esc(amountText(line.boxes,line.quantityUnit) + " · " + line.product + (line.price !== null ? " · " + String(line.price).replace(".",",") + " €/" + line.priceUnit : "")
            + (line.supplier ? " · " + line.supplier : "")) + "</li>").join("") + '</ul><div><button type="button" class="no">No guardar</button><button type="button" class="yes">Guardar</button></div>';
        box.querySelector(".no").onclick = () => { tools.discard(); tell("El usuario ha descartado el borrador en la pantalla. No se ha guardado ni enviado."); };
        box.querySelector(".yes").onclick = async event => {
          event.target.disabled = true;
          try { await tools.tapSave(); tell(message ? "El usuario ha pulsado Enviar y el recado ya está enviado. No lo envíes otra vez." : "El usuario ha pulsado Guardar y el pedido ya está guardado. No lo guardes otra vez."); }
          catch (error) { event.target.disabled = false; state(error.message); }
        };
      },
    });
    const tell = content => send({type:"session.thinking.append",event_id:crypto.randomUUID(),delegation_id:null,content});

    me.notify = text => {
      if (!ready || channel?.readyState !== "open") return false;
      stillHere();
      send({type:"session.commentary.append",event_id:crypto.randomUUID(),delegation_id:null,content:"Acaba de llegar un recado; léeselo al usuario tal cual: «" + text.slice(0,600) + "»"});
      return true;
    };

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
        const output = await tools.run(event.item.name,event.item.arguments);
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
      if (event.type === "session.started") { ready = true; state("Te escucho"); stillHere(); }
      else if (event.type === "session.input_transcript.delta") {
        tools.hear(event.delta || "",event.start_ms,event.end_ms); stillHere(); state("Te escucho"); caption = "";
      } else if (event.type === "session.output_transcript.delta") {
        stillHere(); state("Aguacatín");
        if (Date.now() - captionAt > 2500) caption = "";
        captionAt = Date.now(); caption = (caption + (event.delta || "")).slice(-220); at(".said").textContent = caption.trim();
      } else if (event.type === "response.event") void backend(event.event || {});
      else if (event.type === "session.closed") finish(event.reason === "close_requested" ? "" : "La llamada ha terminado.");
      else if (event.type === "error") console.warn("Aguacatín en directo",event.error?.code,event.error?.message);
    }

    function release() {
      cancelAnimationFrame(raf); clearTimeout(quiet); clearTimeout(limit);
      mic?.getTracks().forEach(track => track.stop());
      meter?.close().catch(() => {});
      if (audio) { audio.pause(); audio.srcObject = null; }
      document.removeEventListener("visibilitychange",hidden);
    }
    function finish(message) {
      if (me.closed) return;
      send({type:"session.close"});
      me.closed = true; call = null;
      release();
      // Leave a moment for the close request to go out.
      setTimeout(() => { try { channel?.close(); peer?.close(); } catch {} },800);
      if (!message) { view.remove(); return; }
      state(message); at(".said").textContent = ""; at(".draft").hidden = true;
      at("[data-mute]").textContent = "Volver a llamar"; at("[data-mute]").onclick = () => { view.remove(); start(); };
      at(".hang").textContent = "Cerrar"; at(".hang").onclick = () => view.remove();
    }
    const hidden = () => { if (document.hidden) finish("He colgado al salir de la app."); };
    document.addEventListener("visibilitychange",hidden);
    at(".hang").onclick = () => finish("");
    at("[data-write]").onclick = () => { if (me.closed) view.remove(); else finish(""); openClassic(); };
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
        if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw Error("Este móvil no permite la voz en directo.");
        mic = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
        if (!active()) return release();
        peer = new RTCPeerConnection();
        for (const track of mic.getAudioTracks()) peer.addTrack(track,mic);
        peer.ontrack = ({ streams:[stream], track }) => {
          const sound = stream || new MediaStream([track]);
          audio = new Audio(); audio.autoplay = true; audio.srcObject = sound; audio.play().catch(() => {}); level(sound);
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
        const { data: answer, error } = await api.functions.invoke("sg10-aguacatin-live",{body:{workspace,sdp:peer.localDescription.sdp}});
        if (error) {
          const detail = await error.context?.json?.().catch(() => null);
          throw Error(detail?.error || "No se pudo abrir la voz en directo.");
        }
        if (!active()) return release();
        await peer.setRemoteDescription({type:"answer",sdp:answer.sdp});
        limit = setTimeout(() => finish("Llevamos quince minutos. Vuelve a llamar si me necesitas."),LIMIT);
        setTimeout(() => { if (active() && !ready) finish("No he conseguido conectar. Prueba otra vez."); },15_000);
      } catch (error) {
        finish(error?.name === "NotAllowedError" ? "Necesito permiso para usar el micrófono." : error?.name === "NotReadableError" ? (/SGCorredoresAndroid/.test(navigator.userAgent) ? "No puedo abrir el micrófono. Actualiza la app de Android en Ajustes; si ya está al día, cierra la que lo esté usando." : "Otra aplicación está usando el micrófono.") : error?.message || "No se pudo conectar.");
      }
    })();
  }
  return { start, active: () => Boolean(call), notify: text => Boolean(call?.notify?.(text)) };
}
