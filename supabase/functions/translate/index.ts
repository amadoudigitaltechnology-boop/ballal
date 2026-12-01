// BITIKI — Traduction de l'interface. Ne traduit QUE les textes de l'application (liste strings.json),
// une seule fois par langue (liste d'empreintes allowed.ts, regénérée avec les textes) : le résultat est gardé dans ui_translations et lu ensuite par tous.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { ALLOWED as LIST } from "./allowed.ts";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ENV = Deno.env.toObject();
const pick = (re: RegExp) => (Object.entries(ENV).find(([k, v]) => re.test(k.trim()) && v.trim())?.[1] ?? "").trim();
const GEMINI = pick(/^GEMINI_?API_?KEY$/i);
const ANTHROPIC = pick(/^ANTHROPIC_?API_?KEY$/i);
const GEMINI_MODEL = pick(/^GEMINI_?MODEL$/i) || "gemini-flash-latest";
const ALLOWED = new Set(LIST.split(" "));
const fnv = (s: string) => {
  let x = 0x811c9dc5;
  for (const c of new TextEncoder().encode(s)) x = Math.imul(x ^ c, 0x01000193) >>> 0;
  return x.toString(36);
};
const NAMES: Record<string, string> = { en: "English", ar: "Arabic (Modern Standard)", zh: "Simplified Chinese", pt: "Portuguese", es: "Spanish" };
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const prompt = (lang: string, items: string[]) =>
  `Translate these user-interface texts of "Bitiki", an African online marketplace app, from French to ${NAMES[lang]}.
Rules: natural, short, app-style wording; keep placeholders like {0} {1} exactly; keep brand and product names unchanged (Bitiki, Amadou Technology, GeniusPay, Wave, Orange Money, MTN, WhatsApp, Google, Gemini); keep city and country names in their usual ${NAMES[lang]} form; keep punctuation style natural for the language; no explanations.
Return ONLY a JSON array of strings, same order and same length as the input.
Input: ${JSON.stringify(items)}`;

async function ask(text: string): Promise<string> {
  if (GEMINI) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": GEMINI },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json", maxOutputTokens: 16000 } }),
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`gemini_${r.status}`);
    return (b?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  }
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: pick(/^ANTHROPIC_?MODEL$/i) || "claude-haiku-5-5", max_tokens: 16000, messages: [{ role: "user", content: text }] }),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`anthropic_${r.status}`);
  return (b?.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method" });
  if (!GEMINI && !ANTHROPIC) return json(503, { error: "no_ai" });
  const body = await req.json().catch(() => ({}));
  const lang = String(body?.lang ?? "");
  if (!NAMES[lang]) return json(400, { error: "lang" });
  const wanted = [...new Set((Array.isArray(body?.strings) ? body.strings : []).map(String))].filter((s) => ALLOWED.has(fnv(s))).slice(0, 100);
  if (!wanted.length) return json(200, { t: {} });

  const out: Record<string, string> = {};
  const { data: have } = await supa.from("ui_translations").select("src, dst").eq("lang", lang).in("src", wanted);
  (have ?? []).forEach((r) => (out[r.src] = r.dst));
  const todo = wanted.filter((s) => !out[s]);
  if (todo.length) {
    try {
      const raw = await ask(prompt(lang, todo));
      const arr = JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1));
      if (Array.isArray(arr) && arr.length === todo.length) {
        const rows = todo
          .map((src, i) => ({ lang, src, dst: String(arr[i] ?? "").trim() }))
          .filter((r) => r.dst && (r.src.match(/\{\d+\}/g) ?? []).every((p) => r.dst.includes(p)));
        if (rows.length) await supa.from("ui_translations").upsert(rows, { onConflict: "lang,src" });
        rows.forEach((r) => (out[r.src] = r.dst));
      }
    } catch (e) {
      console.error("translate", lang, String(e));
    }
  }
  return json(200, { t: out });
});
