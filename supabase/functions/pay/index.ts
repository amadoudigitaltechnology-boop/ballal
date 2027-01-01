// BALLAL — création d’un paiement GeniusPay (Wave, Orange Money, MTN, carte), facturé en FCFA (XOF).
// Appelée par l'application avec le jeton de l'utilisateur. Le montant vient UNIQUEMENT des réglages serveur.
// Pays autorisés : app_settings.geniuspay_countries. Secrets : GENIUSPAY_API_KEY, GENIUSPAY_API_SECRET.
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const supa = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// Lecture tolérante des secrets (accepte une petite faute de nom ou un espace en trop).
const ENV = Deno.env.toObject();
// Le nom exact passe avant les variantes (si une ancienne clé traîne sous un autre nom).
const envFind = (exact: string, re: RegExp) =>
  ((ENV[exact] ?? "").trim() ||
    (Object.entries(ENV).find(([k, v]) => re.test(k.trim()) && v.trim())?.[1] ?? "")).trim().replace(/^["']|["']$/g, "");
const GP_KEY = envFind("GENIUSPAY_API_KEY", /^GENIUS_?PAY_?API_?KEY$/i);
const GP_SECRET = envFind("GENIUSPAY_API_SECRET", /^GENIUS_?PAY_?API_?SECRETS?$/i);
const GP_BASE = "https://geniuspay.ci/api/v1/merchant";
// GnakryPay (Guinée, GNF) : prioritaire pour les comptes guinéens dès que la clé est posée. Secret : GNAKRYPAY_SECRET_KEY.
// Si la valeur collée contient « Bearer » ou des guillemets, on garde seulement la clé sk_live_… / sk_test_….
const GK_RAW = envFind("GNAKRYPAY_SECRET_KEY", /^GNAKRY_?PAY_?(SECRET_?|API_?)?KEYS?$/i);
const GK_KEY = (GK_RAW.match(/sk_(live|test)_[A-Za-z0-9]+/) ?? [GK_RAW])[0];
const GK_BASE = "https://api.gnakrypay.com/v1";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  // Utilisateur authentifié (jeton Supabase vérifié par le serveur).
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await supa.auth.getUser(jwt);
  const user = auth?.user;
  if (!user) return json(401, { error: "unauthorized" });

  // Pays servis par GeniusPay (réglage serveur, modifiable).
  const { data: prof } = await supa.from("profiles").select("country_code").eq("id", user.id).maybeSingle();
  const country = (prof?.country_code as string | null) ?? "GN";
  const useGnakry = country === "GN" && !!GK_KEY;
  if (!useGnakry) {
  const { data: gc } = await supa.from("app_settings").select("value").eq("key", "geniuspay_countries").maybeSingle();
  if (!(Array.isArray(gc?.value) && gc!.value.includes(country))) return json(403, { error: "country_not_supported" });
  }
  if (!useGnakry && (!GP_KEY || !GP_SECRET)) {
    console.warn("GENIUSPAY secrets introuvables. Noms vus :", Object.entries(ENV).filter(([k]) => /GENIUS/i.test(k)).map(([k, v]) => `[${k}]=${v.trim() ? "rempli" : "VIDE"}`).join(", ") || "aucun");
    return json(503, { error: "payment_not_configured" });
  }

  let input: { verification_id?: string; listing_id?: string; purpose?: string; days?: number; budget?: number } = {};
  try {
    input = (await req.json()) ?? {};
  } catch { /* corps invalide */ }

  // Plafond : 10 tentatives de paiement par heure.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await supa.from("payments").select("id", { count: "exact", head: true }).eq("user_id", user.id).gt("created_at", since);
  if ((count ?? 0) >= 10) {
    console.warn("BALLAL_SECURITY payment_rate_limited", user.id);
    return json(429, { error: "rate_limited" });
  }

  let row: Record<string, unknown>;
  let amount: number;
  let description: string;

  if (input.purpose === "listing_boost") {
    // Boost d'une annonce du Marketplace : seul son vendeur peut la booster, et elle doit être en ligne.
    const listingId = input.listing_id;
    if (!listingId || !/^[0-9a-f-]{36}$/i.test(listingId)) return json(400, { error: "bad_request" });
    const { data: l } = await supa.from("listings").select("id, seller_id, status, title").eq("id", listingId).maybeSingle();
    if (!l || l.seller_id !== user.id || l.status !== "active") return json(404, { error: "listing_not_found" });
    // Formules Starter / Standard / Premium (grille « boost_plans ») ; l'ancien boost au budget reste accepté pour les anciennes versions.
    const { data: plans } = await supa.from("app_settings").select("value").eq("key", "boost_plans").maybeSingle();
    const plan = input.budget == null
      ? (Array.isArray(plans?.value) ? plans!.value : []).find((p: { days: number }) => p.days === Number(input.days))
      : null;
    let days: number;
    if (plan && Number(plan.price_gnf) > 0) {
      days = Number(plan.days);
      amount = Number(plan.price_gnf);
    } else {
      const { data: pr } = await supa.from("app_settings").select("value").eq("key", "listing_boost_pricing").maybeSingle();
      const daily = Number(pr?.value?.daily_gnf) || 8800;
      const min = Number(pr?.value?.min_gnf) || 26400;
      const max = Number(pr?.value?.max_gnf) || 880000;
      const budget = Math.round(Number(input.budget));
      if (!Number.isFinite(budget) || budget < min || budget > max) return json(400, { error: "bad_plan" });
      days = Math.min(90, Math.max(1, Math.floor(budget / daily)));
      amount = budget;
    }
    description = `Boost annonce Bitiki ${days} jours`;
    row = { user_id: user.id, purpose: "listing_boost", listing_id: listingId, boost_days: days, amount_gnf: amount };
  } else if (input.purpose === "boost") {
    // Sponsorisation : réservée aux pros ; le prix vient de la grille « boost_plans » des réglages.
    const { data: pro } = await supa.from("professional_profiles").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!pro) return json(403, { error: "not_professional" });
    const { data: plans } = await supa.from("app_settings").select("value").eq("key", "boost_plans").maybeSingle();
    const plan = (Array.isArray(plans?.value) ? plans!.value : []).find((p: { days: number }) => p.days === Number(input.days));
    if (!plan || !(Number(plan.price_gnf) > 0)) return json(400, { error: "bad_plan" });
    amount = Number(plan.price_gnf);
    description = `Sponsorisation Bitiki ${plan.days} jours`;
    row = { user_id: user.id, purpose: "boost", boost_days: plan.days, amount_gnf: amount };
  } else if (input.purpose === "badge_renewal") {
    // Renouvellement mensuel du badge : l'identité doit déjà avoir été vérifiée une fois.
    const { data: ok } = await supa.from("verification_documents").select("id").eq("user_id", user.id).eq("status", "approved").limit(1).maybeSingle();
    if (!ok) return json(404, { error: "verification_not_found" });
    const { data: fee } = await supa.from("app_settings").select("value").eq("key", "verification_fee_gnf").maybeSingle();
    amount = Number(fee?.value);
    if (!Number.isFinite(amount) || amount <= 0) return json(503, { error: "fee_not_configured" });
    description = "Badge vérifié Bitiki (1 mois)";
    row = { user_id: user.id, purpose: "badge_renewal", amount_gnf: amount };
  } else {
    const verificationId = input.verification_id;
    if (!verificationId || !/^[0-9a-f-]{36}$/i.test(verificationId)) return json(400, { error: "bad_request" });
    // La demande de vérification doit appartenir à l'utilisateur, être en attente et non payée.
    const { data: doc } = await supa
      .from("verification_documents")
      .select("id, user_id, status, payment_reference")
      .eq("id", verificationId)
      .maybeSingle();
    if (!doc || doc.user_id !== user.id || doc.status !== "pending") return json(404, { error: "verification_not_found" });
    if (doc.payment_reference) return json(409, { error: "already_paid" });
    const { data: fee } = await supa.from("app_settings").select("value").eq("key", "verification_fee_gnf").maybeSingle();
    amount = Number(fee?.value);
    if (!Number.isFinite(amount) || amount <= 0) return json(503, { error: "fee_not_configured" });
    description = "Vérification du compte Bitiki";
    row = { user_id: user.id, purpose: "verification", verification_id: verificationId, amount_gnf: amount };
  }

  if (useGnakry) return await gnakryCheckout(user, row, amount, description);

  // Prix fixés en GNF, facturés en XOF : arrondi à la centaine supérieure, minimum 200.
  const { data: r } = await supa.from("app_settings").select("value").eq("key", "gnf_per_xof").maybeSingle();
  const rate = Number(r?.value) > 0 ? Number(r!.value) : 15;
  const currency = "XOF";
  const charged = Math.max(200, Math.ceil(amount / rate / 100) * 100);
  row = { ...row, provider: "geniuspay", currency, amount_charged: charged };

  const { data: pay, error: insErr } = await supa.from("payments").insert(row).select("id").single();
  if (insErr || !pay) {
    console.error("payment insert", insErr?.message);
    return json(500, { error: "payment_create_failed" });
  }

  try {
    const back = `${SUPABASE_URL}/functions/v1/geniuspay-webhook?ref=${pay.id}`;
    const { data: u } = await supa.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    const res = await fetch(`${GP_BASE}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-API-Key": GP_KEY, "X-API-Secret": GP_SECRET },
      body: JSON.stringify({
        amount: charged,
        currency: "XOF",
        description,
        customer: { name: (u?.full_name as string | null) ?? undefined, email: user.email ?? undefined, country },
        success_url: back,
        error_url: `${back}&cancel=1`,
        metadata: { payment_id: pay.id, user_id: user.id },
      }),
    });
    const body = await res.json().catch(() => ({}));
    const d = body?.data ?? body;
    const redirectUrl: string | undefined = d?.checkout_url ?? d?.payment_url;
    const reference: string | undefined = d?.reference;
    if (!res.ok || !redirectUrl || !reference) {
      console.error("geniuspay create", res.status, JSON.stringify(body).slice(0, 300));
      await supa.from("payments").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", pay.id);
      return json(502, { error: "gateway_error" });
    }
    await supa.from("payments").update({ redirect_url: redirectUrl, provider_reference: reference, updated_at: new Date().toISOString() }).eq("id", pay.id);
    const environment = String(d?.environment ?? body?.environment ?? "inconnu");
    if (environment !== "live" && environment !== "production") console.warn("BALLAL_PAYMENT_NOT_LIVE geniuspay environment =", environment);
    return json(200, { payment_id: pay.id, redirect_url: redirectUrl, amount: charged, currency, environment, days: row.boost_days ?? null });
  } catch (e) {
    console.error("geniuspay", String(e));
    await supa.from("payments").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", pay.id);
    return json(502, { error: "gateway_error" });
  }
});

// Paiement GnakryPay : checkout hébergé en GNF. La commande n'est validée que par le webhook signé (gnakrypay-webhook).
async function gnakryCheckout(user: { id: string }, base: Record<string, unknown>, amount: number, description: string) {
  const charged = Math.max(1000, Math.ceil(amount));
  const row = { ...base, provider: "gnakrypay", currency: "GNF", amount_charged: charged };
  const { data: pay, error: insErr } = await supa.from("payments").insert(row).select("id").single();
  if (insErr || !pay) {
    console.error("payment insert", insErr?.message);
    return json(500, { error: "payment_create_failed" });
  }
  try {
    const back = `${SUPABASE_URL}/functions/v1/gnakrypay-webhook?ref=${pay.id}`;
    const res = await fetch(`${GK_BASE}/payments/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${GK_KEY}` },
      body: JSON.stringify({
        amount: charged,
        currency: "GNF",
        reference: pay.id,
        return_url: back,
        cancel_url: `${back}&cancel=1`,
        description: description.slice(0, 500),
        metadata: { payment_id: pay.id, user_id: user.id },
        expires_in_minutes: 30,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      // Diagnostic sans exposer la clé : quels noms de secrets existent, et la forme de la clé utilisée.
      const names = Object.keys(ENV).filter((k) => /GNAKRY/i.test(k));
      console.warn("gnakrypay key check", JSON.stringify({ names, len: GK_KEY.length, live: GK_KEY.startsWith("sk_live_"), test: GK_KEY.startsWith("sk_test_"), spaces: /\s/.test(GK_KEY) }));
    }
    const d = body?.data ?? body;
    const redirectUrl: string | undefined = d?.checkout_url;
    if (!res.ok || !redirectUrl || !/^https:\/\//.test(redirectUrl)) {
      console.error("gnakrypay checkout", res.status, JSON.stringify(body).slice(0, 300));
      await supa.from("payments").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", pay.id);
      return json(502, { error: "gateway_error" });
    }
    await supa.from("payments").update({ redirect_url: redirectUrl, updated_at: new Date().toISOString() }).eq("id", pay.id);
    const environment = String(d?.environment ?? "inconnu");
    if (environment !== "LIVE") console.warn("BALLAL_PAYMENT_NOT_LIVE gnakrypay environment =", environment);
    return json(200, { payment_id: pay.id, redirect_url: redirectUrl, amount: charged, currency: "GNF", environment, days: (row as { boost_days?: number }).boost_days ?? null });
  } catch (e) {
    console.error("gnakrypay", String(e));
    await supa.from("payments").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", pay.id);
    return json(502, { error: "gateway_error" });
  }
}
