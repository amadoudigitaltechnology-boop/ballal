import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useSyncExternalStore } from 'react';

import { supabase } from './supabase';

/**
 * Devise d'affichage choisie par l'utilisateur dans Paramètres (dollar par défaut).
 * Les montants restent stockés en GNF côté serveur ; la conversion se fait à l'affichage,
 * et le paiement est converti en monnaie locale en coulisses. Taux réglables par l'admin.
 */
export type CurrencyCode = 'USD' | 'EUR' | 'GNF' | 'XOF' | 'XAF';

export const CURRENCIES: { code: CurrencyCode; label: string; symbol: string; flag: string; iso?: string }[] = [
  { code: 'USD', label: 'Dollar américain', symbol: '$', flag: '🇺🇸', iso: 'us' },
  { code: 'EUR', label: 'Euro', symbol: '€', flag: '🇪🇺', iso: 'eu' },
  { code: 'GNF', label: 'Franc guinéen', symbol: 'GNF', flag: '🇬🇳', iso: 'gn' },
  { code: 'XOF', label: 'Franc CFA (Afrique de l’Ouest)', symbol: 'FCFA', flag: '🌍' },
  { code: 'XAF', label: 'Franc CFA (Afrique centrale)', symbol: 'FCFA', flag: '🌍' },
];

const KEY = 'bitiki_currency_v1';
/** « 1 » si la devise a été choisie à la main dans Paramètres (elle prime alors sur le pays). */
const USER_KEY = 'bitiki_currency_user';
// GNF pour 1 unité de chaque devise.
let RATES: Record<CurrencyCode, number> = { USD: 8800, EUR: 9860, GNF: 1, XOF: 15.03, XAF: 15.03 };
let CURRENT: CurrencyCode = 'USD';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function currentCurrency() {
  return CURRENT;
}
export function currencyInfo(code: CurrencyCode = CURRENT) {
  return CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0];
}
/** GNF pour 1 dollar (pas des boutons + / − du boost). */
export function gnfPerUsd() {
  return RATES.USD;
}

/** Charge la devise choisie et les taux du jour (au démarrage de l'app). */
export async function loadRates() {
  const saved = (await AsyncStorage.getItem(KEY).catch(() => null)) as CurrencyCode | null;
  if (saved && CURRENCIES.some((c) => c.code === saved)) CURRENT = saved;
  const { data } = await supabase.from('app_settings').select('key, value').in('key', ['currency_rates', 'gnf_per_usd']);
  for (const row of (data ?? []) as { key: string; value: unknown }[]) {
    if (row.key === 'currency_rates' && row.value && typeof row.value === 'object') {
      const next = { ...RATES };
      for (const c of CURRENCIES) {
        const r = Number((row.value as Record<string, unknown>)[c.code]);
        if (r > 0) next[c.code] = r;
      }
      RATES = next;
    }
    if (row.key === 'gnf_per_usd' && Number(row.value) > 100) RATES = { ...RATES, USD: Number(row.value) };
  }
  emit();
}

export async function setCurrency(code: CurrencyCode, byUser = true) {
  CURRENT = code;
  await AsyncStorage.setItem(KEY, code).catch(() => undefined);
  if (byUser) await AsyncStorage.setItem(USER_KEY, '1').catch(() => undefined);
  emit();
}

const UEMOA = ['SN', 'CI', 'ML', 'BF', 'TG', 'BJ', 'NE', 'GW'];
const CEMAC = ['CM', 'GA', 'CG', 'TD', 'CF', 'GQ'];
/** Devise de la monnaie du pays (dollar pour les pays dont la monnaie n'est pas proposée). */
const EURO = ['FR', 'BE', 'DE', 'ES', 'IT', 'PT', 'NL', 'LU', 'IE', 'AT', 'FI', 'GR', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR', 'MC', 'AD', 'SM', 'VA', 'ME', 'XK'];
export function currencyForCountry(country: string | null): CurrencyCode {
  if (country === 'GN') return 'GNF';
  if (country && UEMOA.includes(country)) return 'XOF';
  if (country && CEMAC.includes(country)) return 'XAF';
  if (country && EURO.includes(country)) return 'EUR';
  return 'USD';
}
export async function applyCountryCurrency(country: string | null) {
  if (!country) return;
  if ((await AsyncStorage.getItem(USER_KEY).catch(() => null)) === '1') return;
  const code = currencyForCountry(country);
  if (code !== CURRENT) await setCurrency(code, false);
}

/** Re-rend l'écran quand la devise change. */
export function useCurrency() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => CURRENT,
  );
}

/** Montant stocké en GNF → texte dans la devise choisie : 25 $ · 23,50 € · 220 000 GNF · 14 600 FCFA */
export function usd(gnf: number, code: CurrencyCode = CURRENT): string {
  const info = currencyInfo(code);
  const raw = gnf / RATES[code];
  const decimals = code === 'USD' || code === 'EUR';
  const v = decimals ? Math.round(raw * 100) / 100 : Math.round(raw);
  const whole = !decimals || Number.isInteger(v) || v >= 1000;
  const txt = v.toLocaleString('fr-FR', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).replace(/\s| /g, ' ');
  return `${txt} ${info.symbol}`;
}
export const money = usd;

/** Montant saisi dans la devise choisie → GNF à stocker. */
export function usdToGnf(amount: number, code: CurrencyCode = CURRENT): number {
  return Math.round(amount * RATES[code]);
}

export function useMoney() {
  useCurrency();
  return useCallback((gnf: number, _approx = false) => usd(gnf), []);
}
