// Private messages between two people of the team. Shown on arrival, read aloud, answered with a tap.
import { esc } from "./common.js?v=10.0.0-rc.156";

const FIELDS = "id,sender,recipient,body,reply_to,created_at,read_at";
const css = `
#sgRecado{position:fixed;left:10px;right:10px;top:calc(10px + env(safe-area-inset-top));z-index:5200;max-width:460px;margin:auto;background:#fffdf7;color:#183b27;border:2px solid #ba8c27;border-radius:18px;padding:16px;box-shadow:0 12px 40px #0007}
#sgRecado h3{margin:0 0 6px;font-size:17px;color:#865b07}#sgRecado .body{margin:0 0 12px;font-size:21px;line-height:1.35;font-weight:650;overflow-wrap:anywhere}
#sgRecado .actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0}#sgRecado button{min-height:48px;margin:0;font-size:16px;font-weight:700;border:0;border-radius:12px;background:#e9eee9;color:#183b27}
#sgRecado .yes{background:#157a43;color:#fff}#sgRecado input{width:100%;box-sizing:border-box;font-size:17px;padding:12px;margin:0 0 8px}#sgRecado p{margin:8px 0 0;font-size:15px}#sgRecado [hidden]{display:none!important}`;

export function installMessages({ say, live, names, pushReady, enablePush }) {
  let current = null, queue = [], card = null, seen = new Set(), closed = new Set();
  const nameOf = id => names(id) || "SG Corredores";
  async function read(scope, id) { const { error } = await scope.api.rpc("sg10_read_staff_message",{message:id}); if (error) throw error; }
  function next() {
    if (card || !queue.length || !current) return;
    const scope = current, row = queue.shift(), reply = Boolean(row.reply_to), from = nameOf(row.sender);
    if (!document.getElementById("sg-recado-style")) document.head.append(Object.assign(document.createElement("style"),{id:"sg-recado-style",textContent:css}));
    const box = card = document.createElement("section");
    box.id = "sgRecado"; box.setAttribute("role","alertdialog"); box.setAttribute("aria-label","Recado de " + from);
    box.innerHTML = "<h3>" + (reply ? esc(from) + " contesta" : "Recado de " + esc(from)) + '</h3><p class="body"></p>'
      + '<form hidden><input maxlength="500" aria-label="Tu respuesta" placeholder="Escribe tu respuesta"><div class="actions"><button type="button" data-back>Volver</button><button class="yes">Enviar</button></div></form>'
      + '<div class="actions" data-main>' + (reply ? '<button type="button" data-hear>🔊 Oír</button><button type="button" class="yes" data-ok>Vale</button>'
        : '<button type="button" class="yes" data-ok>👂 Oído</button><button type="button" class="yes" data-done>✓ Hecho</button><button type="button" data-reply>Contestar</button><button type="button" data-hear>🔊 Otra vez</button>')
      + '</div><button type="button" data-push hidden style="width:100%;margin-top:8px">🔔 Que me suene con el móvil bloqueado</button><p role="status" hidden></p>';
    box.querySelector(".body").textContent = row.body;
    const at = selector => box.querySelector(selector), status = text => { at("[role=status]").hidden = !text; at("[role=status]").textContent = text; };
    let repeat = 0;
    const finish = () => { clearInterval(repeat); box.remove(); if (card === box) card = null; closed.add(row.id); next(); };
    const busy = value => { for (const button of box.querySelectorAll("button")) button.disabled = value; };
    async function act(work) {
      busy(true); status("");
      try { await work(); await read(scope,row.id); finish(); }
      catch (error) { busy(false); status(error.message || "No se ha podido enviar. Comprueba la conexión."); }
    }
    // Kept for this card, so a retry never sends the answer twice.
    const request = crypto.randomUUID();
    let sentText = null;
    const answer = text => act(async () => {
      const { error } = await scope.api.rpc("sg10_send_staff_message",{space:scope.workspace,to_user:row.sender,message:text,request:sentText === null || sentText === text ? request : crypto.randomUUID(),reply:row.id});
      sentText = text;
      if (error) throw error;
    });
    const spoken = reply ? from + " contesta: " + row.body : (names(scope.user) ? names(scope.user) + ", tengo" : "Tengo") + " una cosa importante que decirte. " + from + " dice: " + row.body;
    at("[data-hear]").onclick = () => say(spoken);
    at("[data-ok]").onclick = () => act(async () => {});
    if (!reply) {
      at("[data-done]").onclick = () => answer("Hecho");
      at("[data-reply]").onclick = () => { at("form").hidden = false; at("[data-main]").hidden = true; at("input").focus(); };
      at("[data-back]").onclick = () => { at("form").hidden = true; at("[data-main]").hidden = false; };
      at("form").onsubmit = event => { event.preventDefault(); const text = at("input").value.trim(); if (text) void answer(text); };
      if (!pushReady()) {
        const button = at("[data-push]"); button.hidden = false;
        button.onclick = async () => { button.disabled = true; try { await enablePush(); button.hidden = true; status("Listo. Los próximos recados te sonarán."); } catch (error) { button.disabled = false; status(error.message); } };
      }
    }
    document.body.append(box);
    // During a call Aguacatín tells it himself.
    if (!live.notify(spoken)) say(spoken);
    // Insist aloud every five minutes until the person confirms it.
    if (!reply) repeat = setInterval(() => {
      if (card !== box) { clearInterval(repeat); return; }
      if (document.hidden || live.active() || box.contains(document.activeElement) && document.activeElement.matches("input")) return;
      say(spoken);
    },300_000);
  }
  // What happened with the messages I sent.
  const told = new Set(), answered = new Set();
  function follow(scope, row) {
    if (current !== scope || row.sender !== scope.user || row.reply_to) return;
    const key = row.id + (row.read_at ? ":read" : row.alerted_at ? ":late" : "");
    if (told.has(key) || key === row.id) return;
    told.add(key);
    const who = nameOf(row.recipient);
    if (row.read_at) { if (!answered.has(row.id)) toast("✓ " + who + " ha oído tu recado."); return; }
    const text = who + " todavía no ha confirmado tu recado: " + row.body;
    toast("⚠ " + text);
    if (!live.notify(text)) say(text);
  }
  function receive(scope, rows) {
    if (current !== scope) return;
    for (const row of rows) {
      if (row.recipient !== scope.user || row.read_at || seen.has(row.id)) continue;
      seen.add(row.id); queue.push(row);
      if (row.reply_to) answered.add(row.reply_to);
    }
    next();
  }
  async function refresh() {
    const scope = current;
    if (!scope || document.hidden) return;
    const { data, error } = await scope.api.from("sg10_staff_messages").select(FIELDS).eq("recipient",scope.user).is("read_at",null).order("created_at",{ascending:true}).limit(20);
    if (!error) receive(scope,data || []);
  }
  // Anyone in the team can write or dictate one; Aguacatín does the same by voice for the owner.
  function compose() {
    const scope = current;
    if (!scope || document.getElementById("sgNuevoRecado")) return;
    const box = document.createElement("dialog");
    box.id = "sgNuevoRecado";
    box.style.cssText = "width:min(94vw,460px);max-width:94vw;border:2px solid #ba8c27;border-radius:18px;padding:16px;color:#183b27;background:#fffdf7";
    box.innerHTML = '<form><h2 style="margin:0 0 10px">Enviar recado</h2><label>Para <select required style="width:100%;font-size:18px"><option value="">Cargando equipo…</option></select></label>'
      + '<label>Recado <textarea required rows="4" maxlength="500" placeholder="Ej.: echa 20 cajas de limas a Naranjos" style="width:100%;box-sizing:border-box;font-size:18px"></textarea></label>'
      + '<div class="actions" style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" data-mic hidden style="grid-column:1/-1">🎙 Dictar</button><button type="button" data-cancel>Cancelar</button><button class="primary" data-send>Enviar</button></div><p role="status"></p></form><div data-sent></div>';
    document.body.append(box);
    const at = selector => box.querySelector(selector), status = text => { at("[role=status]").textContent = text; };
    let request = crypto.randomUUID(), mic = null;
    at("select").onchange = at("textarea").oninput = () => { request = crypto.randomUUID(); };
    at("[data-cancel]").onclick = () => box.close();
    box.onclose = () => { mic?.abort(); box.remove(); };
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Recognition) {
      const button = at("[data-mic]"); button.hidden = false;
      button.onclick = () => {
        if (mic) { mic.stop(); return; }
        mic = new Recognition(); mic.lang = "es-ES"; mic.interimResults = true;
        const before = at("textarea").value.trim();
        button.textContent = "🔴 Te escucho… toca para terminar";
        mic.onresult = event => { at("textarea").value = [before,[...event.results].map(item => item[0].transcript).join(" ").trim()].filter(Boolean).join(" ").slice(0,500); request = crypto.randomUUID(); };
        mic.onerror = event => { if (event.error !== "aborted" && event.error !== "no-speech") status("No he podido usar el micrófono. Escribe el recado."); };
        mic.onend = () => { mic = null; button.textContent = "🎙 Dictar"; };
        try { mic.start(); } catch { mic = null; button.textContent = "🎙 Dictar"; }
      };
    }
    scope.api.rpc("sg10_message_people",{space:scope.workspace}).then(({ data, error }) => {
      if (error) { status("No se ha podido cargar el equipo."); return; }
      at("select").replaceChildren(new Option("Elige a quién",""),...data.map(person => new Option(person.name + (person.push ? "" : " (sin avisos activados)"),person.id)));
    });
    scope.api.from("sg10_staff_messages").select(FIELDS).eq("sender",scope.user).is("reply_to",null).order("created_at",{ascending:false}).limit(5).then(({ data }) => {
      if (!data?.length) return;
      at("[data-sent]").innerHTML = '<h3 style="margin:14px 0 4px;font-size:16px">Últimos enviados</h3>' + data.map(row => '<p style="margin:0;padding:8px 0;border-top:1px solid #e3ddca;font-size:15px"><b>' + esc(nameOf(row.recipient)) + "</b> · " + esc(row.body.slice(0,90))
        + '<br><span style="color:' + (row.read_at ? "#157a43" : "#a33a1f") + ';font-weight:700">' + (row.read_at ? "✓ Oído a las " + new Date(row.read_at).toLocaleTimeString("es-ES",{timeZone:"Europe/Madrid",hour:"2-digit",minute:"2-digit"}) : "⏳ Sin confirmar") + "</span></p>").join("");
    });
    at("form").onsubmit = async event => {
      event.preventDefault();
      const to = at("select"), name = to.selectedOptions[0]?.textContent.replace(/ \(sin avisos.*/,""), button = at("[data-send]");
      if (scope !== current) { box.close(); return; }
      button.disabled = true; status("Enviando…");
      const { data, error } = await scope.api.rpc("sg10_send_staff_message",{space:scope.workspace,to_user:to.value,message:at("textarea").value.trim(),request});
      if (error) { button.disabled = false; status(error.message); return; }
      box.close();
      toast(data?.push === false ? "Recado enviado. " + name + " lo verá al abrir la app." : "Recado enviado a " + name + ".");
    };
    box.showModal();
  }
  window.sg10NewMessage = compose;
  document.addEventListener("visibilitychange",() => { void refresh(); });
  window.addEventListener("online",() => { void refresh(); });
  return {
    setScope(api, workspace, user) {
      if (current?.channel) current.api.removeChannel(current.channel);
      card?.remove(); card = null; // its timer stops by itself queue = []; seen = new Set(); current = null;
      if (!user) return;
      const scope = current = { api, workspace, user };
      scope.channel = api.channel("sg10-recados-" + crypto.randomUUID()).on("postgres_changes",{
        event:"INSERT",schema:"public",table:"sg10_staff_messages",filter:"recipient=eq." + user,
      },({ new: row }) => receive(scope,[row])).on("postgres_changes",{
        event:"UPDATE",schema:"public",table:"sg10_staff_messages",filter:"sender=eq." + user,
      },({ new: row }) => follow(scope,row)).subscribe(state => { if (state === "SUBSCRIBED") void refresh(); });
      void refresh();
    },
    refresh,
  };
}
