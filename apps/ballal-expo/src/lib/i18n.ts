// Traduction de toute l'interface. Le texte source est le français écrit dans le code ;
// les traductions (anglais, arabe, chinois, portugais, espagnol) sont faites une seule fois par l'IA
// côté serveur, gardées dans la table ui_translations, puis mises en cache sur le téléphone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { useSyncExternalStore } from 'react';

import STRINGS from '../i18n/strings.json';
import { supabase } from '@/lib/supabase';

export type Lang = 'fr' | 'en' | 'ar' | 'zh' | 'pt' | 'es';
export const LANGS: { k: Lang; label: string; flag: string; iso: string }[] = [
  { k: 'fr', label: 'Français', flag: '🇫🇷', iso: 'fr' },
  { k: 'en', label: 'English', flag: '🇬🇧', iso: 'gb' },
  { k: 'ar', label: 'العربية', flag: '🇸🇦', iso: 'sa' },
  { k: 'zh', label: '中文', flag: '🇨🇳', iso: 'cn' },
  { k: 'pt', label: 'Português', flag: '🇵🇹', iso: 'pt' },
  { k: 'es', label: 'Español', flag: '🇪🇸', iso: 'es' },
];
const KEY = 'bitiki_lang';
const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.k === v);

const WHITELIST = new Set<string>(STRINGS as string[]);
// Phrases avec des parties variables : « {0} avis » → /^(.+?) avis$/
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = (STRINGS as string[])
  .filter((s) => /\{\d+\}/.test(s))
  .map((s) => ({ src: s, re: new RegExp('^' + esc(s).replace(/\\\{(\d+)\\\}/g, '(.+?)') + '$', 's'), idx: [...s.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])) }));

const device = (Intl.DateTimeFormat().resolvedOptions().locale ?? 'fr').slice(0, 2);
let lang: Lang = isLang(device) ? device : 'fr';
let dict: Record<string, string> = {};
let memo = new Map<string, string>();
let version = 0;
let loading = false;
const subs = new Set<() => void>();
const emit = () => {
  version++;
  memo = new Map();
  subs.forEach((f) => f());
};

/** Traduit un texte affiché (français → langue choisie). Les textes inconnus (noms, titres d'annonces) restent tels quels. */
export function tr(s: string): string {
  if (lang === 'fr' || !s) return s;
  const hit = memo.get(s);
  if (hit !== undefined) return hit;
  const norm = s.replace(/\s+/g, ' ').trim();
  let r = s;
  if (dict[norm]) r = dict[norm];
  else if (!WHITELIST.has(norm)) {
    for (const p of PATTERNS) {
      const m = norm.match(p.re);
      if (m && dict[p.src]) {
        r = dict[p.src].replace(/\{(\d+)\}/g, (_, n) => m[p.idx.indexOf(Number(n)) + 1] ?? '');
        break;
      }
    }
  }
  memo.set(s, r);
  return r;
}

/** Traductions déjà faites sur le serveur pour une langue. */
async function fetchLang(l: Lang): Promise<Record<string, string>> {
  const all: Record<string, string> = {};
  for (let from = 0; ; from += 1000) {
    const { data } = await supabase.from('ui_translations').select('src, dst').eq('lang', l).range(from, from + 999);
    (data ?? []).forEach((r) => (all[r.src] = r.dst));
    if (!data || data.length < 1000) break;
  }
  return all;
}

/** Fait traduire par le serveur les textes manquants, par paquets ; s'arrête si le serveur ne répond plus. */
async function fill(l: Lang, all: Record<string, string>, onBatch?: () => void, keepGoing: () => boolean = () => true) {
  const missing = (STRINGS as string[]).filter((s) => !all[s]);
  for (let i = 0; i < missing.length && keepGoing(); i += 60) {
    const { data } = await supabase.functions.invoke('translate', { body: { lang: l, strings: missing.slice(i, i + 60) } });
    const got = (data as { t?: Record<string, string> } | null)?.t;
    if (!got || !Object.keys(got).length) return false;
    Object.assign(all, got);
    onBatch?.();
  }
  return (STRINGS as string[]).every((s) => all[s]);
}

/** Pré-traduit en arrière-plan les autres langues, une seule fois par version des textes,
 *  pour que chaque langue soit instantanée pour tout le monde. */
async function warmOthers() {
  const flag = `bitiki_warm_${(STRINGS as string[]).length}`;
  if (await AsyncStorage.getItem(flag).catch(() => '1')) return;
  let done = true;
  for (const { k } of LANGS) {
    if (k === 'fr' || k === lang) continue;
    const all = await fetchLang(k);
    if (Object.keys(all).length >= (STRINGS as string[]).length) continue;
    if (!(await fill(k, all))) done = false;
  }
  if (done) AsyncStorage.setItem(flag, '1').catch(() => {});
}

async function loadLang(l: Lang) {
  if (l === 'fr') {
    dict = {};
    emit();
    setTimeout(() => warmOthers().catch(() => {}), 8000);
    return;
  }
  const cached = await AsyncStorage.getItem(`bitiki_tr_${l}`).catch(() => null);
  if (cached) {
    try {
      dict = JSON.parse(cached);
      emit();
    } catch {}
  }
  loading = true;
  emit();
  try {
    const all: Record<string, string> = { ...dict, ...(await fetchLang(l)) };
    dict = { ...all };
    emit();
    // Ce qui manque encore est traduit par le serveur, par paquets.
    await fill(
      l,
      all,
      () => {
        dict = { ...all };
        emit();
      },
      () => lang === l,
    );
    AsyncStorage.setItem(`bitiki_tr_${l}`, JSON.stringify(all)).catch(() => {});
    setTimeout(() => warmOthers().catch(() => {}), 8000);
  } finally {
    loading = false;
    emit();
  }
}

AsyncStorage.getItem(KEY).then((v) => {
  if (isLang(v)) lang = v;
  loadLang(lang);
});

// Les fenêtres d'alerte sont traduites aussi.
const alert0 = Alert.alert.bind(Alert);
Alert.alert = (title, message, buttons, options) =>
  alert0(tr(title ?? ''), message ? tr(message) : message, buttons?.map((b) => ({ ...b, text: b.text ? tr(b.text) : b.text })), options);

export const getLang = () => lang;
export const isTranslating = () => loading;
export function setLang(l: Lang) {
  lang = l;
  AsyncStorage.setItem(KEY, l);
  loadLang(l);
}
/** Re-rend le composant quand la langue ou les traductions changent. */
export function useLang(): Lang {
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => version,
  );
  return lang;
}

const FR = {
  home: 'Accueil',
  categories: 'Catégories',
  pros: 'Pros',
  cart: 'Panier',
  account: 'Compte',
  products: 'Produits',
  professionals: 'Professionnels',
  search: 'Rechercher sur Bitiki…',
  seeAll: 'Voir tout',
  discover: 'Découvrir',
  invite: 'Inviter des amis',
  inviteSub: 'Gagnez des jours de boost offerts',
  rewards: 'Points de fidélité',
  rewardsSub: 'Convertir en jours de boost',
  courier: 'Espace livreur',
  courierSub: 'Devenir livreur, mes livraisons',
  password: 'Mot de passe',
  settings: 'Paramètres',
  settingsSub: 'Aide, informations légales',
  language: 'Langue',
};
export const t = (k: keyof typeof FR) => tr(FR[k]);
