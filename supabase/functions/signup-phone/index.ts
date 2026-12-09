// BITIKI — Création de compte avec le numéro de téléphone (sans e-mail, sans code).
// Le compte est créé confirmé avec son profil (client, vendeur ou livreur) ; l'application se connecte ensuite.
// Un numéro ne peut servir qu'à un seul compte. 5 créations par heure et par adresse IP.
import { createClient } from "jsr:@supabase/supabase-js@2";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
export const PHONE_DOMAIN = "tel.bitiki.app";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method" });
  const body = await req.json().catch(() => ({}));
  const digits = String(body?.phone ?? "").replace(/\D/g, "");
  const password = String(body?.password ?? "");
  // Numéro international complet : indicatif + numéro, 7 à 15 chiffres.
  if (digits.length < 7 || digits.length > 15 || digits.startsWith("0")) return json(400, { error: "bad_phone" });
  if (password.length < 8 || password.length > 72 || !/[A-Za-zÀ-ÿ]/.test(password) || !/[0-9]/.test(password)) return json(400, { error: "weak_password" });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await supa.from("signup_attempts").select("ip", { count: "exact", head: true }).eq("ip", ip).gt("created_at", since);
  if ((count ?? 0) >= 5) return json(429, { error: "rate_limited" });
  await supa.from("signup_attempts").insert({ ip });

  const phone = "+" + digits;
  const { data: taken } = await supa.from("profiles").select("id").eq("phone", phone).maybeSingle();
  if (taken) return json(409, { error: "phone_taken" });

  // Jeton à usage unique : seul ce serveur peut créer un compte sur le domaine réservé aux numéros.
  const email = `${digits}@${PHONE_DOMAIN}`;
  await supa.from("phone_signup_tokens").upsert({ email, created_at: new Date().toISOString() });
  const { data: created, error } = await supa.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { phone_signup: true },
    user_metadata: { phone, password_set: true },
  });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return json(409, { error: "phone_taken" });
    console.error("signup-phone", error.message);
    return json(500, { error: "signup_failed" });
  }
  // Profil complet d'un coup (client, vendeur ou livreur) : nom, pays, ville, boutique, véhicule…
  const p = typeof body?.profile === "object" && body.profile ? body.profile : null;
  if (p && created?.user?.id) {
    const { error: e2 } = await supa.rpc("complete_signup", { p_user: created.user.id, p });
    if (e2) console.error("complete_signup", e2.message);
  }
  return json(200, { ok: true });
});
