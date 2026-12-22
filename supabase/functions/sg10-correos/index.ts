import { createClient } from "npm:@supabase/supabase-js@2.89.0";

// Read-only view of the company Gmail for the owner and allowed accounts: list, read one email, open an attachment.
// Nothing is sent, deleted or marked as read.
const cors = {
  "Access-Control-Allow-Origin": "https://sg-corredores.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const WORKSPACE = "abcdbeef-08b8-4d42-ac70-07ac691ae59a";
const id = /^[a-f0-9]{10,32}$/i;
const folders: Record<string, string> = { inbox: "INBOX", sent: "SENT", all: "" };
type Part = { filename?: string; mimeType?: string; partId?: string; headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[] };
const flat = (p: Part): Part[] => [p, ...(p.parts ?? []).flatMap(flat)];
const header = (p: Part | undefined, n: string) => p?.headers?.find(h => h.name.toLowerCase() === n)?.value ?? "";
function decode(data = "") {
  const b = data.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b.padEnd(Math.ceil(b.length / 4) * 4, "="));
  return new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0)));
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
    if (raw.length > 2000) return reply({ error: "Solicitud incorrecta." }, 413);
    const { action = "list", folder = "inbox", q = "", page = null, message = null, attachment = null } = JSON.parse(raw || "{}");
    // The database decides with the caller's own session: the owner, or an account allowed to read the mail.
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!, {
      global: { headers: { Authorization: "Bearer " + jwt } }, auth: { persistSession: false } });
    const allowed = await caller.rpc("sg10_can_read_mail", { space: WORKSPACE });
    if (allowed.error) throw allowed.error;
    if (allowed.data !== true) return reply({ error: "Esta cuenta no tiene permiso para ver los correos." }, 403);

    // The Gmail authorisation belongs to an owner; use the caller's, else the only owner's.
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
    if (!oauth.ok) return reply({ error: "Gmail necesita que vuelvas a autorizarlo en Ajustes." }, 502);
    const { access_token } = await oauth.json();
    const gmail = async (path: string) => {
      const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me" + path,
        { headers: { Authorization: "Bearer " + access_token }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw Error(r.status === 403 ? "Gmail no permite leer este buzón con la autorización actual." : "Gmail no responde (" + r.status + ").");
      return r.json();
    };

    if (action === "list") {
      if (!(folder in folders) || typeof q !== "string" || q.length > 200 || (page !== null && (typeof page !== "string" || !/^[\w-]{1,64}$/.test(page))))
        return reply({ error: "Solicitud incorrecta." }, 400);
      const params = new URLSearchParams({ maxResults: "30" });
      if (folders[folder]) params.set("labelIds", folders[folder]);
      if (q.trim()) params.set("q", q.trim());
      if (page) params.set("pageToken", page);
      const list = await gmail("/messages?" + params);
      const items = await Promise.all((list.messages ?? []).map(async (m: { id: string }) => {
        const x = await gmail("/messages/" + m.id + "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date");
        return { id: x.id, from: header(x.payload, "from"), to: header(x.payload, "to"), subject: header(x.payload, "subject"),
          date: Number(x.internalDate) || null, snippet: x.snippet ?? "", unread: (x.labelIds ?? []).includes("UNREAD"),
          attachments: /multipart\/mixed/i.test(x.payload?.mimeType ?? "") };
      }));
      return reply({ items, next: list.nextPageToken ?? null });
    }
    if (typeof message !== "string" || !id.test(message)) return reply({ error: "Solicitud incorrecta." }, 400);
    const x = await gmail("/messages/" + message + "?format=full");
    const parts = flat(x.payload ?? {});
    if (action === "read") {
      const html = parts.find(p => p.mimeType === "text/html" && !p.filename && p.body?.data);
      const text = parts.find(p => p.mimeType === "text/plain" && !p.filename && p.body?.data);
      return reply({ id: x.id, from: header(x.payload, "from"), to: header(x.payload, "to"), cc: header(x.payload, "cc"),
        subject: header(x.payload, "subject"), date: Number(x.internalDate) || null,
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
    return reply({ error: e instanceof Error && /^Gmail/.test(e.message) ? e.message : "No se han podido leer los correos." }, 500);
  }
});
