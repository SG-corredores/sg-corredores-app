// Shared look of Comisiones, Facturas and Correos: green heading, one list, one clear button.
(() => {
  const E = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const cash = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
  const arrow = '<svg class="sgs-arrow" width="10" height="18" viewBox="0 0 10 18" aria-hidden="true"><path d="M2 2l6 7-6 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const back = label => '<button type="button" class="sgs-back" data-back><svg width="10" height="18" viewBox="0 0 10 18" aria-hidden="true"><path d="M8 2L2 9l6 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' + E(label) + "</button>";
  // «Hoy», «Ayer» or «martes 22 de diciembre».
  const dayName = (value, today) => {
    const at = new Date(value + "T12:00:00Z");
    if (!value || Number.isNaN(+at)) return "Sin fecha";
    const gap = Math.round((new Date(today + "T12:00:00Z") - at) / 864e5);
    if (gap === 0) return "Hoy";
    if (gap === 1) return "Ayer";
    const text = at.toLocaleDateString("es-ES", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", ...(value.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) }).replace(",", "");
    return text[0].toUpperCase() + text.slice(1);
  };
  const addDays = (value, days) => { const at = new Date(value + "T12:00:00Z"); at.setUTCDate(at.getUTCDate() + days); return at.toISOString().slice(0, 10); };
  const plain = v => String(v ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // The only client whose whole name appears in the text; null when none or more than one does.
  const clientIn = (text, clients) => {
    const words = " " + plain(text) + " ";
    const found = clients.filter(c => plain(c.name).length >= 4 && words.includes(" " + plain(c.name) + " "));
    return found.length === 1 ? found[0].id : null;
  };
  // Phones do not show a PDF inside a page: there each page is drawn as a picture.
  async function pdf(holder, url, alive = () => holder.isConnected) {
    const link = `<a class="sgs-link" href="${E(url)}" target="_blank" rel="noopener noreferrer">Abrir a pantalla completa</a>`;
    if (matchMedia("(min-width:960px) and (hover:hover) and (pointer:fine)").matches) {
      holder.innerHTML = `<iframe title="Factura" src="${E(url)}#navpanes=0&view=FitH&zoom=page-width"></iframe>${link}`;
      return;
    }
    holder.innerHTML = '<p class="sgs-muted" role="status">Abriendo la factura…</p>';
    let task;
    try {
      const cdn = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
      const pdfjs = await import(cdn + "pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = cdn + "pdf.worker.mjs";
      task = pdfjs.getDocument({ url, isEvalSupported: false, enableXfa: false });
      const file = await task.promise;
      if (!alive()) return;
      holder.innerHTML = "";
      const shown = Math.min(file.numPages, 5);
      for (let n = 1; n <= shown; n++) {
        const page = await file.getPage(n), ratio = Math.min(devicePixelRatio || 1, 2), width = Math.max(240, holder.clientWidth);
        const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Página " + n + " de " + file.numPages);
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
        if (!alive()) return;
        holder.append(canvas);
      }
      holder.insertAdjacentHTML("beforeend", (file.numPages > shown ? `<p class="sgs-muted">Hay ${file.numPages} páginas.</p>` : "") + link);
    } catch (_) {
      if (alive()) holder.innerHTML = '<p class="sgs-muted">No se puede ver aquí.</p>' + link;
    } finally { task?.destroy().catch(() => {}); }
  }
  async function invoicePdf(holder, hash, alive) {
    if (!holder) return;
    if (!/^[0-9a-f]{64}$/.test(hash ?? "")) { holder.innerHTML = '<p class="sgs-muted">Esta factura no tiene guardado el PDF original.</p>'; return; }
    holder.innerHTML = '<p class="sgs-muted" role="status">Abriendo la factura…</p>';
    const { data, error } = await api.storage.from("sg10-facturas-originales").createSignedUrl(workspace + "/" + hash + ".pdf", 900);
    if (!alive()) return;
    if (error || !data?.signedUrl) { holder.innerHTML = '<p class="sgs-muted">No se ha podido abrir el PDF.</p>'; return; }
    await pdf(holder, data.signedUrl, alive);
  }
  window.sgSimple = { E, euro: v => v == null || v === "" || !Number.isFinite(Number(v)) ? "" : cash.format(Number(v)).replace("-", "−"), arrow, back, dayName, addDays, clientIn, plain, pdf, invoicePdf };

  const style = document.createElement("style");
  style.id = "sg-simple-style";
  style.textContent = `
.sgs{--g:#103d2b;--line:#e6dcc4;color:#202b25;font-size:17px;line-height:1.35}
.sgs *{box-sizing:border-box}
.sgs h2,.sgs h3{color:inherit;margin:0;line-height:1.2}
.sgs button{font:inherit;letter-spacing:0!important;text-transform:none!important}
.sgs :focus-visible{outline:3px solid #b99552!important;outline-offset:2px}
.sgs-top{background:var(--g);color:#fff;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px;margin-bottom:12px}
.sgs-top h2{font-size:24px;font-weight:700;color:#fff}
.sgs-top label{color:#fff;font-size:15px;margin:0}
.sgs-top select,.sgs-top input{height:50px;border:0;border-radius:12px;background:#fff;color:#202b25;font-size:18px;font-weight:600;margin:6px 0 0;padding:0 12px;width:100%}
.sgs-total{font-size:44px;line-height:1.1;font-weight:700;font-variant-numeric:tabular-nums}
.sgs-top small{font-size:16px;color:#d5e6db}
.sgs-tabs{display:flex;gap:4px;background:#0a2c1f;border-radius:14px;padding:4px}
.sgs .sgs-tabs button{flex:1 1 auto;min-height:44px!important;border:0!important;border-radius:11px!important;background:transparent!important;color:#fff!important;font-size:16px!important;font-weight:600!important;padding:4px 6px!important;box-shadow:none!important}
.sgs .sgs-tabs button[aria-pressed=true]{background:#fff!important;color:var(--g)!important;font-weight:700!important}
.sgs .sgs-back{align-self:flex-start;display:inline-flex;align-items:center;gap:10px;min-height:44px!important;border:0!important;background:transparent!important;color:#fff!important;padding:0 8px 0 0!important;font-size:17px!important;font-weight:600!important;box-shadow:none!important}
.sgs-list{background:#fff;border:1px solid #ddd2b8;border-radius:16px;overflow:hidden;margin:0 0 14px}
.sgs .sgs-row{width:100%;min-height:68px!important;height:auto!important;max-height:none!important;display:flex!important;align-items:center;justify-content:space-between;gap:12px;text-align:left!important;background:#fff!important;color:#202b25!important;border:0!important;border-bottom:1px solid var(--line)!important;border-radius:0!important;padding:10px 14px!important;box-shadow:none!important;white-space:normal!important;margin:0;font-weight:400!important}
.sgs .sgs-row:last-child{border-bottom:0!important}
.sgs button.sgs-row:hover{background:#f7f3e8!important}.sgs .sgs-row.open{background:#e6efe8!important}
.sgs-row>span:first-of-type{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sgs-row b{font-size:18px;font-weight:700;overflow-wrap:anywhere}
.sgs-row small{font-size:15px;color:#56645b}
.sgs-row small.ok{color:#2f6b48}.sgs-row small.warn{color:#8a4b00}
.sgs-num{display:flex;align-items:center;gap:10px;font-size:18px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.sgs-arrow{color:#7b877f;flex:none}
.sgs-row input[type=checkbox]{width:26px;height:26px;flex:none;margin:0;accent-color:var(--g)}
.sgs-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;margin-bottom:4px}
.sgs-head h3{font-size:18px}
.sgs .sgs-link{display:inline-flex;align-items:center;min-height:44px!important;border:0!important;background:transparent!important;color:var(--g)!important;padding:0!important;font-size:16px!important;font-weight:700!important;text-decoration:underline;box-shadow:none!important;text-align:left}
.sgs .sgs-warn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px!important;border:0!important;border-radius:14px!important;background:#ffe7b8!important;color:#4a3200!important;padding:10px 16px!important;font-size:17px!important;font-weight:700!important;text-align:left!important;margin:0 0 12px;box-shadow:none!important;white-space:normal!important}
.sgs-warn u{white-space:nowrap}
.sgs-ask{background:#ffe7b8;color:#3f2b00;border-radius:16px;padding:14px;margin-bottom:12px;display:flex;flex-direction:column;gap:10px}
.sgs-ask b{font-size:18px}.sgs-ask select{height:50px;font-size:17px;margin:0;border:1px solid #b99552;border-radius:12px;background:#fff}
.sgs .sgs-main,.sgs .sgs-second{min-height:54px!important;border-radius:14px!important;font-size:18px!important;font-weight:700!important;padding:10px 16px!important;box-shadow:none!important;white-space:normal!important}
.sgs .sgs-main{background:var(--g)!important;color:#fff!important;border:0!important}
.sgs .sgs-second{background:#fff!important;color:var(--g)!important;border:2px solid var(--g)!important}
.sgs .sgs-small{min-height:44px!important;font-size:16px!important;padding:6px 12px!important;border-radius:12px!important}
.sgs button:disabled{opacity:.5;cursor:default}
.sgs-foot{position:sticky;bottom:0;display:flex;gap:10px;padding:10px 0;background:linear-gradient(transparent,#faf8f1 14px);box-shadow:0 30px 0 #faf8f1;z-index:3}
.sgs-foot>*{flex:1 1 0}.sgs-foot>.sgs-main{flex:1.5 1 0}
.sgs-muted{color:#56645b;font-size:16px;margin:8px 0}
.sgs-status{margin:0 0 10px;font-size:16px;font-weight:600;color:var(--g)}.sgs-status:empty{display:none}.sgs-status.bad{color:#9e2525}
.sgs-form{background:#fff;border:2px solid var(--g);border-radius:16px;padding:14px;margin-bottom:12px;display:flex;flex-direction:column;gap:10px}
.sgs-form label{margin:0;font-size:16px}.sgs-form input:not([type=checkbox]),.sgs-form select,.sgs-form textarea{width:100%;font-size:17px;min-height:48px;margin-top:4px}
.sgs-form .sgs-check{display:flex;align-items:center;gap:10px}.sgs-form .sgs-check input{width:24px;height:24px;margin:0;flex:none}
.sgs-form>div{display:flex;gap:10px}.sgs-form>div>*{flex:1}
.sgs-switch{display:flex!important;align-items:center;justify-content:space-between;gap:12px;min-height:54px;background:#fff;border:1px solid #ddd2b8;border-radius:14px;padding:6px 14px;margin:0 0 12px!important;font-size:17px!important;font-weight:600!important;color:#202b25}
.sgs-switch input{appearance:none;-webkit-appearance:none;width:56px!important;height:32px;min-height:0;flex:none;border:0!important;border-radius:16px;background:#8a958d;position:relative;margin:0;padding:0;cursor:pointer;transition:background .15s}
.sgs-switch input::after{content:"";position:absolute;left:3px;top:3px;width:26px;height:26px;border-radius:50%;background:#fff;transition:transform .15s}
.sgs-switch input:checked{background:#1f7a4a}.sgs-switch input:checked::after{transform:translateX(24px)}.sgs-switch input:disabled{opacity:.45}
.sgs-more{margin:6px 0 14px}.sgs-more summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--g);font-weight:700;font-size:16px;text-decoration:underline}
.sgs-more .sgs-dates{display:flex;gap:10px;flex-wrap:wrap}.sgs-more .sgs-dates label{flex:1 1 130px;margin:0}
.sgs-pdf canvas{display:block;width:100%;height:auto;border:1px solid #ddd2b8;border-radius:10px;background:#fff;margin-bottom:8px}
.sgs-pdf iframe{width:100%;height:calc(100dvh - 330px);min-height:420px;border:1px solid #ddd2b8;border-radius:12px;background:#fff}
.sgs-empty{display:none}
/* Inside the app its own Atrás button does this, and the avocado and the walkie need their place under the big buttons. */
#content .sgs-back,#content .sg-mail-head{display:none!important}
#app>#content .sgs-foot,#content .sgs-foot{bottom:46px;box-shadow:0 60px 0 #faf8f1}
.sgs-panes.open>.sgs-left{display:none}.sgs-panes:not(.open)>.sgs-right{display:none}
@media screen and (min-width:960px) and (hover:hover) and (pointer:fine){
 .sgs-panes{display:grid;grid-template-columns:minmax(340px,42%) minmax(0,1fr);gap:18px;align-items:start}
 .sgs-panes>.sgs-left,.sgs-panes>.sgs-right{display:block!important;min-width:0}
 .sgs-panes>.sgs-right{position:sticky;top:12px}
 .sgs-right .sgs-back{display:none!important}
 .sgs-empty{display:grid;place-items:center;min-height:300px;border:1px dashed #cdbf9b;border-radius:18px;color:#56645b;text-align:center;padding:20px}
}`;
  document.head.append(style);
})();
