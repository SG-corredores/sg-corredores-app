const VERSION = "10.0.0-rc.190";
const CACHE = "sg10-shell-" + VERSION + "-printfix3-radarfix2-latestquote1-pushfix1-kevinprint1-inboxperf1-fcmcallback2-carmode1-wake1-carcontrols1-carvoice1-print11pt-colclient1-voicehints1-delete1";
const base = self.registration.scope;
const url = (path) => new URL(path,base).href;
const shell = [
  "sg10/esmeralda/owner-theme.js","Index.html","index.html","instalar.html","sg10/invite-install.js","version.json","sg10/purchase-work.js","portal.html","portal.webmanifest","manifest.webmanifest","sg10/common.js","sg10/staff.js","sg10/operations.js","sg10/individual-count.js","sg10/device-transfer.js","sg10/last-load.js","sg10/commissions.js","sg10/simple-ui.js","sg10/walkie.js","sg10/walkie-realtime.js","sg10/walkie-audio.js","sg10/walkie-worklet.js","sg10/portal.js","sg10/portal-carousel.js","sg10/portal-aguacatin.js","sg10/aguacatin-controls.js","sg10/order-voice.js","sg10/order-hints.js","sg10/aguacatin-live.js","sg10/aguacatin-tools.js","sg10/market-outlook.js","sg10/recados.js",
  "sg10/ui.css","sg10/portal.css","sg10/logotipo.png","sg10/logo-premium.svg","sg10/portada-clientes.webp","sg10/aguacatin.png","sg10/palet-madera.jpg","icon-192.png","icon-512.png","icon-maskable-512.png",
];
const versioned = new Set(["sg10/esmeralda/owner-theme.js","sg10/invite-install.js", "sg10/portal.js","sg10/order-voice.js", "sg10/order-hints.js", "sg10/aguacatin-live.js", "sg10/aguacatin-tools.js", "sg10/market-outlook.js", "sg10/recados.js", "sg10/common.js", "sg10/ui.css", "sg10/portal.css", "sg10/purchase-work.js", "sg10/staff.js", "sg10/operations.js", "sg10/individual-count.js", "sg10/device-transfer.js", "sg10/last-load.js", "sg10/commissions.js","sg10/simple-ui.js", "sg10/walkie.js"].map(path => new URL(path,base).pathname));
const allowed = new Set(shell.map(path => new URL(path,base).pathname));

function releaseUrl(path) {
  const asset = new URL(path,base);
  if (versioned.has(asset.pathname)) asset.searchParams.set("v",VERSION);
  return asset.href;
}
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(shell.map(path => new Request(releaseUrl(path),{cache:"reload"})))).then(() => self.skipWaiting()));
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "SG_SKIP_WAITING") event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE && key.startsWith("sg10-shell-")) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const target = new URL(request.url);
  if (request.method === "POST" && target.href === url("share-receive")) {
    event.respondWith((async () => {
      const data = await request.formData();
      const inbox = await caches.open("sg-share-inbox");
      await inbox.put(url("share-inbox"),new Response(data));
      return Response.redirect(url("Index.html?shared=1"),303);
    })());
    return;
  }
  if (request.method !== "GET" || target.origin !== new URL(base).origin || !allowed.has(target.pathname)) return;
  if (target.pathname === new URL("version.json",base).pathname) {
    event.respondWith(fetch(request,{cache:"no-store"}));
    return;
  }
  event.respondWith((async () => {
    try {
      const response = await fetch(request, {cache:"no-cache"});
      if (response.ok) return response;
    } catch {}
    const cache = await caches.open(CACHE);
    const asset = versioned.has(target.pathname) && target.searchParams.has("v")
      ? target.href
      : releaseUrl(target.pathname);
    return await cache.match(asset) ?? Response.error();
  })());
});
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data?.json() ?? {}; } catch { data = {body:event.data?.text()}; }
  const target = new URL(data.portal === true ? "portal.html" : "Index.html",base);
  if (Number.isSafeInteger(data.event) && data.event > 0) target.searchParams.set("sg_event",String(data.event));
  // Older push workers send the event title rather than its kind.
  const audible = typeof data.kind === "string"
    ? ["nuevo_pedido","pedido_cliente","recado"].includes(data.kind)
    : ["Nuevo pedido","Pedido nuevo de cliente"].includes(data.title);
  event.waitUntil(self.registration.showNotification(
    typeof data.title === "string" ? data.title : "SG Corredores",
    { silent:!audible, body:typeof data.body === "string" ? data.body : "Tienes un aviso nuevo.", icon:url("icon-192.png"),
      badge:url("icon-192.png"), tag:typeof data.tag === "string" ? data.tag : undefined, renotify:typeof data.tag === "string" && data.kind === "recado", data:{url:target.href} },
  ));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url ?? url("Index.html"),base);
  if (target.origin !== new URL(base).origin || ![url("Index.html"),url("portal.html")].includes(target.origin + target.pathname)) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const active = windows.find(client => new URL(client.url).pathname === target.pathname);
    if (active) {
      await active.navigate(target.href);
      await active.focus();
    } else await self.clients.openWindow(target.href);
  })());
});
