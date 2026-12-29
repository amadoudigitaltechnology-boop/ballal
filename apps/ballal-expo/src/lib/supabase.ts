import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { env } from './env';


/** Même base que l'application Flutter : comptes, pros, messages partagés. */
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true, // l'utilisateur reste connecté entre deux ouvertures
    detectSessionInUrl: false,
  },
});

// Rafraîchit la session seulement quand l'application est au premier plan.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

// Présence « En ligne / Vu il y a… » : signale l'activité toutes les 60 s quand l'app est ouverte.
let lastTouch = 0;
export function touchPresence() {
  const now = Date.now();
  if (now - lastTouch < 45000) return;
  lastTouch = now;
  supabase.auth.getSession().then(({ data }) => {
    if (data.session) supabase.rpc('touch_presence').then(() => undefined, () => undefined);
  });
}
touchPresence();
setInterval(() => {
  if (Platform.OS === 'web' || AppState.currentState === 'active') touchPresence();
}, 60000);
if (Platform.OS !== 'web') AppState.addEventListener('change', (s) => { if (s === 'active') touchPresence(); });

/** « En ligne », « Vu il y a 5 min », « Vu hier à 14:02 »… */
export function seenLabel(iso: string | null | undefined): { online: boolean; text: string } {
  if (!iso) return { online: false, text: 'Hors ligne' };
  const d = new Date(iso);
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 2) return { online: true, text: 'En ligne' };
  if (min < 60) return { online: false, text: `Vu il y a ${min} min` };
  const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (min < 24 * 60 && new Date().getDate() === d.getDate()) return { online: false, text: `Vu aujourd’hui à ${hh}` };
  if (min < 48 * 60) return { online: false, text: `Vu hier à ${hh}` };
  return { online: false, text: `Vu le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` };
}

export function publicUrl(bucket: string, path?: string | null): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** Message d'erreur lisible en français. */
export function friendlyError(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  const l = m.toLowerCase();
  if (l.includes('invalid login') || l.includes('invalid credentials')) return 'E-mail ou mot de passe incorrect.';
  if (l.includes('already registered') || l.includes('already_registered')) return 'Un compte existe déjà avec cet e-mail (peut-être créé avec Google). Connectez-vous avec Google, ou touchez « Mot de passe oublié ».';
  if (l.includes('not confirmed')) return 'Confirmez d’abord votre e-mail avec le code reçu.';
  if (l.includes('expired') || l.includes('otp')) return 'Code incorrect ou expiré.';
  if (l.includes('network') || l.includes('fetch')) return 'Pas de connexion Internet.';
  if (l.includes('rate limit')) return 'Trop de tentatives. Réessayez dans quelques minutes.';
  if (l.includes('database error saving new user') || l.includes('invalid_email')) return 'Adresse e-mail refusée (adresse temporaire ou invalide). Utilisez votre numéro de téléphone.';
  if (l.includes('verification_required')) return 'Votre période gratuite est terminée : faites-vous vérifier pour continuer.';
  if (l.includes('seller_not_verified')) return 'Ce vendeur ne peut pas recevoir de commandes pour le moment (compte non vérifié).';
  if (l.includes('courier_unavailable')) return 'Aucun livreur disponible parmi ceux choisis.';
  if (l.includes('bad_status')) return 'Cette commande a déjà changé d’étape.';
  return 'Une erreur s’est produite. Réessayez.';
}

/** Mot de passe robuste : 8 caractères, au moins une lettre et un chiffre. */
export function strongPassword(p: string): boolean {
  return p.length >= 8 && /[A-Za-zÀ-ÿ]/.test(p) && /[0-9]/.test(p);
}

/** Compte créé avec Google sans mot de passe BITIKI : on lui fait créer un mot de passe. */
export function needsPassword(user: { app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> } | null | undefined): boolean {
  if (!user) return false;
  const provider = (user.app_metadata?.provider as string | undefined) ?? 'email';
  return provider !== 'email' && !user.user_metadata?.password_set;
}
