import { createClient } from "npm:@supabase/supabase-js@2.89.0";

// Zona Clientes: a short-lived link to the PDF of an invoice that was shared with that client.
// The database checks with the caller's own session that the invoice is theirs.
const cors = {
  "Access-Control-Allow-Origin": "https://sg-corredores.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const uuid = /^[0-9a-f-]{36}$/;

Deno.serve(async request => {
  const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: cors });
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);
  try {
    const jwt = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!jwt) return reply({ error: "Inicia sesión." }, 401);
    const raw = await request.text();
    if (raw.length > 500) return reply({ error: "Solicitud incorrecta." }, 413);
    const { space, company, invoice } = JSON.parse(raw || "{}");
    if (!uuid.test(space ?? "") || !uuid.test(invoice ?? "") || typeof company !== "string" || company.length > 100) return reply({ error: "Solicitud incorrecta." }, 400);
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!, {
      global: { headers: { Authorization: "Bearer " + jwt } }, auth: { persistSession: false } });
    const hash = await caller.rpc("sg10_portal_invoice_pdf", { space, company, invoice });
    if (hash.error) return reply({ error: "No tienes acceso a esta factura." }, 403);
    if (!/^[0-9a-f]{64}$/.test(hash.data ?? "")) return reply({ error: "Esta factura no tiene PDF." }, 404);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const signed = await admin.storage.from("sg10-facturas-originales").createSignedUrl(space + "/" + hash.data + ".pdf", 120, { download: "Factura.pdf" });
    if (signed.error || !signed.data?.signedUrl) return reply({ error: "No se ha podido abrir la factura." }, 500);
    return reply({ url: signed.data.signedUrl });
  } catch (e) {
    console.error(e);
    return reply({ error: "No se ha podido abrir la factura." }, 500);
  }
});
