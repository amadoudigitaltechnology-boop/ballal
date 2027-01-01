/** Temps de course estimé automatiquement (gratuit, OpenStreetMap) : départ → arrivée. */
type Pt = { lat: number; lng: number };
const cache = new Map<string, Pt | null>();

async function geocode(q: string): Promise<Pt | null> {
  const key = q.trim().toLowerCase();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key) ?? null;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'Bitiki/1.0 (amadoutechnology.com)', 'Accept-Language': 'fr' },
    });
    const j = (await r.json()) as { lat: string; lon: string }[];
    const pt = j?.[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
    cache.set(key, pt);
    return pt;
  } catch {
    return null;
  }
}

function km(a: Pt, b: Pt) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Essaie l'adresse complète, puis des morceaux plus larges (quartier, ville). */
async function locate(parts: string[]): Promise<Pt | null> {
  const clean = parts.map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < clean.length; i++) {
    const pt = await geocode(clean.slice(i).join(', '));
    if (pt) return pt;
  }
  return null;
}

/** Minutes estimées (trajet routier ≈ 1,35 × vol d'oiseau, ~20 km/h en ville, +5 min de retrait). */
export async function estimateMinutes(from: string[], to: string[]): Promise<{ minutes: number; km: number } | null> {
  const [a, b] = await Promise.all([locate(from), locate(to)]);
  if (!a || !b) return null;
  const d = km(a, b) * 1.35;
  if (d > 300) return null;
  return { minutes: Math.max(10, Math.round((d / 20) * 60 + 5)), km: Math.round(d * 10) / 10 };
}
