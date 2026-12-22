import { createClient } from "npm:@supabase/supabase-js@2.89.0";

// Company Gmail (serranogagocopias) for the owner and allowed accounts:
// list, read, open attachments, and send, reply or forward. Nothing is deleted or marked as read.
const cors = {
  "Access-Control-Allow-Origin": "https://sg-corredores.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const WORKSPACE = "abcdbeef-08b8-4d42-ac70-07ac691ae59a";
const MAILBOX = "serranogagocopias@gmail.com";
const id = /^[a-f0-9]{10,32}$/i;
const folders: Record<string, string> = { inbox: "INBOX", sent: "SENT", all: "" };
type Part = { filename?: string; mimeType?: string; partId?: string; headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[] };
type File = { name: string; type: string; data: string };
// deno-lint-ignore no-explicit-any
type Gmail = (path: string, body?: unknown) => Promise<any>;
const flat = (p: Part): Part[] => [p, ...(p.parts ?? []).flatMap(flat)];
const header = (p: Part | undefined, n: string) => p?.headers?.find(h => h.name.toLowerCase() === n)?.value ?? "";
function decode(data = "") {
  const b = data.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b.padEnd(Math.ceil(b.length / 4) * 4, "="));
  return new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0)));
}
const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const utf8 = (v: string) => b64(new TextEncoder().encode(v));
const word = (v: string) => /^[\x20-\x7e]*$/.test(v) ? v : "=?UTF-8?B?" + utf8(v) + "?=";
const wrap = (v: string) => v.replace(/.{1,76}/g, "$&\r\n");
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
const address = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
function recipients(v: unknown) {
  const list = String(v ?? "").split(/[,;\s]+/).map(x => x.trim().replace(/^<|>$/g, "")).filter(Boolean);
  const bad = list.filter(x => !address.test(x));
  if (bad.length) throw new UserError("Revisa las direcciones: " + bad.join(", "));
  return list;
}
class UserError extends Error {}

// deno-lint-ignore no-explicit-any
async function send(input: any, gmail: Gmail, sender: string, admin: any) {
  const to = recipients(input.to), cc = recipients(input.cc);
  if (!to.length) throw new UserError("Pon al menos un destinatario.");
  if (to.length + cc.length > 20) throw new UserError("Como mucho 20 destinatarios por correo.");
  const subject = clean(input.subject, 300), text = String(input.text ?? "").slice(0, 200_000);
  if (!subject && !text.trim()) throw new UserError("Escribe un asunto o un mensaje.");
  const files: File[] = [];
  for (const f of Array.isArray(input.files) ? input.files.slice(0, 10) : []) {
    if (typeof f?.data !== "string" || !/^[A-Za-z0-9+/=]*$/.test(f.data)) throw new UserError("Adjunto no válido.");
    files.push({ name: clean(f.name, 150).replace(/"/g, "") || "archivo",
      type: /^[\w.+-]+\/[\w.+-]+$/.test(f.type) ? f.type : "application/octet-stream", data: f.data });
  }
  // Invoices from the client's folder: their original PDFs are attached from storage.
  const invoices: { id: string; client: string }[] = [];
  const client = typeof input.client === "string" ? input.client.slice(0, 100) : "";
  for (const id of Array.isArray(input.invoices) ? input.invoices.slice(0, 10) : []) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || !client) throw new UserError("Factura no válida.");
    const row = await admin.from("sg_invoices").select("invoice_number,invoice_data,sg10_pdf_hash").eq("workspace_id", WORKSPACE).eq("id", id).maybeSingle();
    if (row.error || !/^[0-9a-f]{64}$/.test(row.data?.sg10_pdf_hash ?? "")) throw new UserError("Una factura no tiene el PDF original.");
    const file = await admin.storage.from("sg10-facturas-originales").download(WORKSPACE + "/" + row.data.sg10_pdf_hash + ".pdf");
    if (file.error) throw new UserError("No se ha podido leer el PDF de una factura.");
    const number = String(row.data.invoice_data?.numero || row.data.invoice_number || "").replace(/[^\w.-]+/g, "-").slice(0, 40);
    const supplier = String(row.data.invoice_data?.proveedor || "").replace(/[^\p{L}\p{N} .-]+/gu, "").trim().slice(0, 40);
    files.push({ name: ["Factura", supplier, number].filter(Boolean).join(" ") + ".pdf", type: "application/pdf",
      data: b64(new Uint8Array(await file.data.arrayBuffer())) });
    invoices.push({ id, client });
  }
  let threadId: string | undefined, refs = "";
  if (typeof input.of === "string" && id.test(input.of) && ["reply", "forward"].includes(input.mode)) {
    const base = await gmail("/messages/" + input.of + "?format=full");
    const msgId = header(base.payload, "message-id");
    if (input.mode === "reply") { threadId = base.threadId; refs = msgId; }
    if (input.mode === "forward") {
      for (const p of flat(base.payload ?? {}).filter(p => p.filename && p.body?.attachmentId).slice(0, 10)) {
        if ((p.body?.size ?? 0) > 10_000_000) continue;
        const a = await gmail("/messages/" + base.id + "/attachments/" + encodeURIComponent(p.body!.attachmentId!));
        files.push({ name: p.filename!.replace(/"/g, ""), type: p.mimeType || "application/octet-stream",
          data: String(a.data ?? "").replace(/-/g, "+").replace(/_/g, "/") });
      }
    }
  }
  if (files.reduce((n, f) => n + f.data.length * 0.75, 0) > 18_000_000) throw new UserError("Los adjuntos pasan de 18 MB.");
  const boundary = "sg" + crypto.randomUUID().replace(/-/g, "");
  const head = ["From: SG Corredores <" + MAILBOX + ">", "To: " + to.join(", "), ...(cc.length ? ["Cc: " + cc.join(", ")] : []),
    "Subject: " + word(subject), "MIME-Version: 1.0", ...(refs ? ["In-Reply-To: " + refs, "References: " + refs] : [])];
  const textPart = 'Content-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n' + wrap(utf8(text));
  const mime = files.length
    ? head.concat('Content-Type: multipart/mixed; boundary="' + boundary + '"').join("\r\n") + "\r\n\r\n--" + boundary + "\r\n" + textPart
      + files.map(f => "--" + boundary + "\r\nContent-Type: " + f.type + '; name="' + word(f.name) + '"\r\nContent-Disposition: attachment; filename="'
        + word(f.name) + '"\r\nContent-Transfer-Encoding: base64\r\n\r\n' + wrap(f.data.replace(/\s/g, ""))).join("") + "--" + boundary + "--\r\n"
    : head.join("\r\n") + "\r\n" + textPart;
  const raw = b64(new TextEncoder().encode(mime)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const sent = await gmail("/messages/send", { raw, ...(threadId ? { threadId } : {}) });
  console.log(JSON.stringify({ sent: sent.id, by: sender, recipients: to.length + cc.length, files: files.length, invoices: invoices.length }));
  for (const i of invoices) await admin.rpc("sg10_mark_invoice_emailed", { space: WORKSPACE, invoice: i.id, client: i.client, address: to.concat(cc).join(", "), actor: sender });
  return { ok: true, id: sent.id };
}

Deno.serve(async request => {
  const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: cors });
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
  try {
    const jwt = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!jwt) return reply({ error: "Inicia sesión." }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: { user }, error: authError } = await admin.auth.getUser(jwt);
    if (authError || !user) return reply({ error: "Inicia sesión con tu cuenta." }, 401);
    const raw = await request.text();
    if (raw.length > 26_000_000) return reply({ error: "El correo es demasiado grande." }, 413);
    const input = JSON.parse(raw || "{}");
    const { action = "list", folder = "inbox", q = "", page = null, message = null, attachment = null } = input;
    if (action !== "send" && raw.length > 2000) return reply({ error: "Solicitud incorrecta." }, 413);
    // The database decides with the caller's own session: the owner, or an account allowed to use the mail.
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!, {
      global: { headers: { Authorization: "Bearer " + jwt } }, auth: { persistSession: false } });
    const allowed = await caller.rpc("sg10_can_read_mail", { space: WORKSPACE });
    if (allowed.error) throw allowed.error;
    if (allowed.data !== true) return reply({ error: "Esta cuenta no tiene permiso para los correos." }, 403);

    // The Gmail authorisation belongs to an owner; use the caller's, else an owner's.
    let token = await admin.rpc("sg_gmail_read_token", { p_user_id: user.id });
    if (!token.data) {
      const owners = await admin.from("sg_members").select("user_id").eq("workspace_id", WORKSPACE).eq("role", "owner");
      for (const o of owners.data ?? []) {
        token = await admin.rpc("sg_gmail_read_token", { p_user_id: o.user_id });
        if (token.data) break;
      }
    }
    if (token.error || !token.data) return reply({ error: "Gmail no está conectado. Conéctalo en Ajustes." }, 403);
    const oauth = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(12_000),
      body: new URLSearchParams({ client_id: Deno.env.get("GMAIL_CLIENT_ID")!, client_secret: Deno.env.get("GMAIL_CLIENT_SECRET")!,
        refresh_token: token.data, grant_type: "refresh_token" }) });
    if (!oauth.ok) return reply({ error: "Gmail necesita que vuelvas a conectarlo en Ajustes." }, 502);
    const { access_token } = await oauth.json();
    const gmail: Gmail = async (path, body) => {
      let r: Response;
      // Google limits simultaneous requests per mailbox (429): wait a little and try again.
      for (let attempt = 0; ; attempt++) {
        r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me" + path, {
          method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
          headers: { Authorization: "Bearer " + access_token, ...(body ? { "Content-Type": "application/json" } : {}) },
          signal: AbortSignal.timeout(30_000) });
        if (r.status !== 429 || attempt >= 3 || body) break;
        await r.body?.cancel();
        await new Promise(done => setTimeout(done, 600 * 2 ** attempt + Math.random() * 300));
      }
      if (r.status === 429) throw new UserError("Gmail va saturado ahora mismo. Espera unos segundos y pulsa 🔄.");
      if (r.status === 403 && body) throw new UserError("Para enviar, conecta otra vez Gmail en Ajustes y acepta el permiso de enviar correos.");
      if (r.status === 403) throw new UserError("Gmail no permite leer este buzón con la autorización actual.");
      if (!r.ok) throw new UserError("Gmail no responde (" + r.status + ").");
      return r.json();
    };
    const profile = await gmail("/profile");
    if (String(profile.emailAddress).toLowerCase() !== MAILBOX) return reply({ error: "Gmail está conectado a otra cuenta. Conéctalo con " + MAILBOX + "." }, 403);

    if (action === "send") return reply(await send(input, gmail, user.id, admin));
    if (action === "list") {
      if (!(folder in folders) || typeof q !== "string" || q.length > 200 || (page !== null && (typeof page !== "string" || !/^[\w-]{1,64}$/.test(page))))
        return reply({ error: "Solicitud incorrecta." }, 400);
      const params = new URLSearchParams({ maxResults: "30" });
      if (folders[folder]) params.set("labelIds", folders[folder]);
      if (q.trim()) params.set("q", q.trim());
      if (page) params.set("pageToken", page);
      const list = await gmail("/messages?" + params);
      // A few at a time, so Gmail does not refuse them for being too many at once.
      const ids: { id: string }[] = list.messages ?? [];
      const items = [];
      for (let i = 0; i < ids.length; i += 5) items.push(...await Promise.all(ids.slice(i, i + 5).map(async m => {
        const x = await gmail("/messages/" + m.id + "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date");
        return { id: x.id, from: header(x.payload, "from"), to: header(x.payload, "to"), subject: header(x.payload, "subject"),
          date: Number(x.internalDate) || null, snippet: x.snippet ?? "", unread: (x.labelIds ?? []).includes("UNREAD"),
          attachments: /multipart\/mixed/i.test(x.payload?.mimeType ?? "") };
      })));
      return reply({ items, next: list.nextPageToken ?? null });
    }
    if (typeof message !== "string" || !id.test(message)) return reply({ error: "Solicitud incorrecta." }, 400);
    const x = await gmail("/messages/" + message + "?format=full");
    const parts = flat(x.payload ?? {});
    if (action === "read") {
      const html = parts.find(p => p.mimeType === "text/html" && !p.filename && p.body?.data);
      const text = parts.find(p => p.mimeType === "text/plain" && !p.filename && p.body?.data);
      return reply({ id: x.id, from: header(x.payload, "from"), to: header(x.payload, "to"), cc: header(x.payload, "cc"),
        replyTo: header(x.payload, "reply-to"), subject: header(x.payload, "subject"), date: Number(x.internalDate) || null,
        html: html ? decode(html.body!.data).slice(0, 400_000) : null, text: text ? decode(text.body!.data).slice(0, 200_000) : (x.snippet ?? ""),
        attachments: parts.filter(p => p.filename && p.body?.attachmentId)
          .map(p => ({ part: p.partId, name: p.filename, type: p.mimeType, size: p.body?.size ?? 0 })) });
    }
    if (action === "attachment") {
      const p = parts.find(p => p.partId === attachment && p.filename && p.body?.attachmentId);
      if (!p) return reply({ error: "Adjunto no encontrado." }, 404);
      if ((p.body?.size ?? 0) > 15_000_000) return reply({ error: "El adjunto es demasiado grande para abrirlo aquí." }, 413);
      const a = await gmail("/messages/" + message + "/attachments/" + encodeURIComponent(p.body!.attachmentId!));
      return reply({ name: p.filename, type: p.mimeType || "application/octet-stream", data: String(a.data ?? "").replace(/-/g, "+").replace(/_/g, "/") });
    }
    return reply({ error: "Solicitud incorrecta." }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: e instanceof UserError ? e.message : "No se ha podido completar con Gmail." }, e instanceof UserError ? 400 : 500);
  }
});
