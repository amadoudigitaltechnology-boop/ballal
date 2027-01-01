// BITIKI — confirmations GnakryPay.
//  • POST : webhook signé. X-GnakryPay-Signature = "sha256=" + HMAC-SHA256(corps brut, whsec_…).
//  • GET ?ref=…&gnk_payment=… : retour du client, puis réouverture de l'application.
// Dans les deux cas, le paiement est relu auprès de GnakryPay (référence, montant, environnement) avant de valider.
// Secrets : GNAKRYPAY_SECRET_KEY, GNAKRYPAY_WEBHOOK_SECRET.
import { createClient } from "jsr:@supabase/supabase-js@2";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ENV = Deno.env.toObject();
const envFind = (exact: string, re: RegExp) =>
  (Object.entries(ENV).find(([k, v]) => (k.trim() === exact || re.test(k.trim())) && v.trim())?.[1] ?? "").trim();
const GK_RAW = envFind("GNAKRYPAY_SECRET_KEY", /^GNAKRY_?PAY_?(SECRET_?|API_?)?KEYS?$/i);
// Si la valeur collée contient « Bearer » ou des guillemets, on garde seulement la clé sk_live_… / sk_test_….
const GK_KEY = (GK_RAW.match(/sk_(live|test)_[A-Za-z0-9]+/) ?? [GK_RAW])[0];
const WH_SECRET = envFind("GNAKRYPAY_WEBHOOK_SECRET", /^GNAKRY_?PAY_?WEBHOOK_?SECRETS?$/i);
const GK_BASE = "https://api.gnakrypay.com/v1";
const LIVE = GK_KEY.startsWith("sk_live_");
const APP_RETURN = "com.amadoutechnology.ballal://payment-return";
const UUID = /^[0-9a-f-]{36}$/i;
const GK_ID = /^[A-Za-z0-9_-]{4,80}$/;

async function hmacHex(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Relit un paiement chez GnakryPay et le valide seulement s'il correspond à notre commande. */
async function settle(paymentId: string, gkPaymentId: string): Promise<string> {
  const { data: p } = await supa.from("payments").select("id, status, provider, amount_charged").eq("id", paymentId).maybeSingle();
  if (!p || p.provider !== "gnakrypay") return "unknown";
  if (p.status !== "pending") return p.status;
  if (!GK_ID.test(gkPaymentId)) return "pending";
  const r = await fetch(`${GK_BASE}/payments/${encodeURIComponent(gkPaymentId)}`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${GK_KEY}` },
  });
  const b = await r.json().catch(() => ({}));
  const d = b?.data ?? b;
  if (!r.ok) {
    console.error("gnakrypay status", r.status, JSON.stringify(b).slice(0, 200));
    return "pending";
  }
  if (String(d?.reference ?? "") !== p.id) {
    console.warn("BALLAL_SECURITY gnakrypay_reference_mismatch", p.id, gkPaymentId);
    return "pending";
  }
  // GnakryPay ne renvoie pas toujours « environment » : on refuse seulement un paiement explicitement de test.
  const env = String(d?.environment ?? d?.mode ?? "").toUpperCase();
  await supa.from("payments").update({ provider_reference: gkPaymentId }).eq("id", p.id);
  if (LIVE && (env === "TEST" || env === "SANDBOX")) {
    console.warn("BALLAL_SECURITY gnakrypay_not_live", p.id, env);
    return "pending";
  }
  if (String(d?.currency ?? "GNF").toUpperCase() !== "GNF") return "pending";
  const status = String(d?.payment_status ?? d?.status ?? "").toUpperCase();
  console.log("gnakrypay settle", p.id, status, env || "-");
  if (status === "SUCCESS" || status === "SUCCEEDED" || status === "COMPLETED") {
    const paid = Number(d?.amount);
    await supa.rpc("payment_mark_success", {
      p_payment: p.id,
      p_tx: `GNK-${gkPaymentId}`,
      p_paid: Number.isFinite(paid) ? Math.round(paid) : null,
      p_method: String(d?.operator ?? "gnakrypay").slice(0, 40),
    });
    return "success";
  }
  if (["FAILED", "EXPIRED", "CANCELLED", "CANCELED"].includes(status)) {
    await supa.from("payments").update({ status: status === "FAILED" ? "failed" : "cancelled", updated_at: new Date().toISOString() }).eq("id", p.id);
    return "failed";
  }
  return "pending";
}

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const ref = url.searchParams.get("ref") ?? "";
    const gk = url.searchParams.get("gnk_payment") ?? "";
    let status = url.searchParams.get("cancel") || url.searchParams.get("gnk_cancelled") ? "cancelled" : "pending";
    if (UUID.test(ref) && gk && GK_KEY) {
      try {
        status = await settle(ref, gk);
      } catch (e) {
        console.error("return", String(e));
      }
    }
    return Response.redirect(`${APP_RETURN}?ref=${encodeURIComponent(ref)}&status=${status}`, 302);
  }

  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = await req.text();
  const header = (req.headers.get("x-gnakrypay-signature") ?? "").trim();
  const expected = WH_SECRET ? "sha256=" + (await hmacHex(raw, WH_SECRET)) : "";
  if (!expected || !header || !sameText(header.toLowerCase(), expected)) {
    console.warn("BALLAL_SECURITY gnakrypay_bad_signature", req.headers.get("x-forwarded-for") ?? "");
    return new Response("unauthorized", { status: 401 });
  }

  let event: Record<string, any> = {};
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }
  const d = event?.data ?? event;
  const name = req.headers.get("x-gnakrypay-event") ?? event?.event ?? event?.type ?? "";
  if (!String(name).startsWith("payment.")) return ok({ ignored: true });
  const metaId: string | null = d?.metadata?.payment_id ?? null;
  const ref = String(d?.reference ?? metaId ?? "");
  const gk = String(d?.payment_id ?? "");
  if (!UUID.test(ref) || !gk) return ok({ ignored: true });

  try {
    return ok({ status: await settle(ref, gk) });
  } catch (e) {
    console.error("webhook", String(e));
    return new Response("retry", { status: 500 });
  }
});
