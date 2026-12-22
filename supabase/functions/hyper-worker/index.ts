import { createClient } from "npm:@supabase/supabase-js@2";
const redirect =
"https://zyzcnosaavvcijsmcowq.supabase.co/functions/v1/hyper-worker";
const origin = "https://sg-corredores.github.io";
const cors = {
"Access-Control-Allow-Origin": origin,
"Access-Control-Allow-Headers":
"authorization, apikey, content-type, x-client-info",
"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
"Cache-Control": "no-store",
"Referrer-Policy": "no-referrer"
};
async function hash(value: string) {
const bytes = await crypto.subtle.digest(
"SHA-256",
new TextEncoder().encode(value)
);
return Array.from(new Uint8Array(bytes))
.map(b => b.toString(16).padStart(2, "0"))
.join("");
}
Deno.serve(async (req) => {
const reply = (data: object, status = 200) =>
Response.json(data, { status, headers: cors });
if (req.method === "OPTIONS") {
return new Response(null, { headers: cors });
}
try {
const db = createClient(
Deno.env.get("SUPABASE_URL")!,
Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
{ auth: { persistSession: false } }
);
const clientId = Deno.env.get("GMAIL_CLIENT_ID");
const secret = Deno.env.get("GMAIL_CLIENT_SECRET");
if (!clientId || !secret) {
return reply({ error: "Faltan credenciales" }, 503);
}
if (req.method === "POST") {
const token = req.headers
.get("Authorization")
?.replace(/^Bearer\s+/i, "");
if (!token) {
return reply({ error: "Sin autorización" }, 401);
}
const { data, error } = await db.auth.getUser(token);
if (error || !data.user || data.user.is_anonymous) {
return reply({ error: "Acceso denegado" }, 401);
}
const state = crypto.randomUUID() + crypto.randomUUID();
const { error: stateError } = await db.rpc(
"sg_gmail_start",
{
p_user_id: data.user.id,
p_state_hash: await hash(state)
}
);
if (stateError) {
return reply({ error: "Acceso no autorizado" }, 403);
}
const url = new URL(
"https://accounts.google.com/o/oauth2/v2/auth"
);
url.search = new URLSearchParams({
client_id: clientId,
redirect_uri: redirect,
response_type: "code",
scope: "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send",
access_type: "offline",
prompt: "consent select_account",
state
}).toString();
return reply({ url: url.toString() });
}
if (req.method === "GET") {
const url = new URL(req.url);
const code = url.searchParams.get("code");
const state = url.searchParams.get("state");
if (!code || !state || state.length !== 72) {
return reply({ error: "Autorización incompleta" }, 400);
}
const { data: userId, error } = await db.rpc(
"sg_gmail_consume",
{ p_state_hash: await hash(state) }
);
if (error || !userId) {
return reply({
error: "Autorización inválida o caducada"
}, 403);
}
const response = await fetch(
"https://oauth2.googleapis.com/token",
{
method: "POST",
headers: {
"Content-Type": "application/x-www-form-urlencoded"
},
body: new URLSearchParams({
code,
client_id: clientId,
client_secret: secret,
redirect_uri: redirect,
grant_type: "authorization_code"
})
}
);
const tokens = await response.json();
if (!response.ok || !tokens.refresh_token) {
return reply({
error: "Google no concedió acceso permanente"
}, 400);
}
const scopes = String(tokens.scope || "").split(" ");
if (!scopes.includes(
"https://www.googleapis.com/auth/gmail.readonly"
)) {
return reply({
error: "Permiso de lectura no concedido"
}, 403);
}
const { error: saveError } = await db.rpc(
"sg_gmail_store_token",
{
p_user_id: userId,
p_refresh_token: tokens.refresh_token
}
);
if (saveError) {
return reply({
error: "No se pudo guardar la conexión"
}, 500);
}
return new Response(
"Gmail conectado correctamente. Puedes cerrar esta ventana.",
{
headers: {
...cors,
"Content-Type": "text/plain; charset=utf-8"
}
}
);
}
return reply({ error: "Método no permitido" }, 405);
} catch {
return reply({ error: "Error de conexión" }, 500);
}
});
