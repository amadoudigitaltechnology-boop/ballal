import { useCallback } from 'react';

import { supabase } from './supabase';

/**
 * Tous les prix sont affichés en dollars US, pour tout le monde.
 * Les montants restent stockés en GNF côté serveur ; la conversion en monnaie locale (GNF, FCFA)
 * se fait en coulisses au moment du paiement. Taux réglable par l'admin (app_settings.gnf_per_usd).
 */
let GNF_PER_USD = 8800;

export function gnfPerUsd() {
  return GNF_PER_USD;
}

/** Charge le taux du jour (appelé au démarrage de l'app). */
export async function loadRates() {
  const { data } = await supabase.from('app_settings').select('value').eq('key', 'gnf_per_usd').maybeSingle();
  const r = Number(data?.value);
  if (r > 100) GNF_PER_USD = r;
}

/** 25 $ · 12,50 $ */
export function usd(gnf: number): string {
  const v = Math.round((gnf / GNF_PER_USD) * 100) / 100;
  const whole = Number.isInteger(v) || v >= 1000;
  return `${(whole ? Math.round(v) : v).toLocaleString('fr-FR', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).replace(/\s| /g, ' ')} $`;
}

/** Montant saisi en dollars → GNF à stocker. */
export function usdToGnf(dollars: number): number {
  return Math.round(dollars * GNF_PER_USD);
}

/** Conservé pour les écrans de paiement : même affichage en dollars. */
export function useMoney() {
  return useCallback((gnf: number, _approx = false) => usd(gnf), []);
}
