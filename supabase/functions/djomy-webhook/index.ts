// BALLAL — Djomy retiré définitivement. Cette adresse ne traite plus rien.
Deno.serve(() => new Response(JSON.stringify({ error: "gone" }), { status: 410, headers: { "Content-Type": "application/json" } }));
