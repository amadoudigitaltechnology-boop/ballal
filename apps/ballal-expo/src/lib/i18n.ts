// Traduction de toute l'interface. Le texte source est le français écrit dans le code ;
// les traductions (anglais, arabe, chinois, portugais, espagnol) sont faites une seule fois par l'IA
// côté serveur, gardées dans la table ui_translations, puis mises en cache sur le téléphone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { useSyncExternalStore } from 'react';

import STRINGS from '../i18n/strings.json';
import { supabase } from '@/lib/supabase';

export type Lang = 'fr' | 'en' | 'ar' | 'zh' | 'pt' | 'es';
export const LANGS: { k: Lang; label: string; flag: string }[] = [
  { k: 'fr', label: 'Français', flag: '🇫🇷' },
  { k: 'en', label: 'English', flag: '🇬🇧' },
  { k: 'ar', label: 'العربية', flag: '🇸🇦' },
  { k: 'zh', label: '中文', flag: '🇨🇳' },
  { k: 'pt', label: 'Português', flag: '🇵🇹' },
  { k: 'es', label: 'Español', flag: '🇪🇸' },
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

async function loadLang(l: Lang) {
  if (l === 'fr') {
    dict = {};
    return emit();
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
    const all: Record<string, string> = { ...dict };
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase.from('ui_translations').select('src, dst').eq('lang', l).range(from, from + 999);
      (data ?? []).forEach((r) => (all[r.src] = r.dst));
      if (!data || data.length < 1000) break;
    }
    dict = all;
    emit();
    // Ce qui manque encore est traduit par le serveur, par paquets.
    const missing = (STRINGS as string[]).filter((s) => !all[s]);
    for (let i = 0; i < missing.length && lang === l; i += 80) {
      const { data } = await supabase.functions.invoke('translate', { body: { lang: l, strings: missing.slice(i, i + 80) } });
      const got = (data as { t?: Record<string, string> } | null)?.t;
      if (!got) break;
      Object.assign(all, got);
      dict = { ...all };
      emit();
    }
    AsyncStorage.setItem(`bitiki_tr_${l}`, JSON.stringify(all)).catch(() => {});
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
  rewards: 'Fidélité et livraison',
  rewardsSub: 'Points, devenir livreur',
  password: 'Mot de passe',
  settings: 'Paramètres',
  settingsSub: 'Aide, informations légales',
  language: 'Langue',
};
export const t = (k: keyof typeof FR) => tr(FR[k]);
