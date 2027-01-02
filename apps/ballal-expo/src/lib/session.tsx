import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { applyCountryCurrency } from './money';
import { unregisterPush } from './push';
import { supabase } from './supabase';

type Profile = { fullName: string | null; avatarPath: string | null; status: string; roles: string[]; countryCode: string | null };

type Ctx = {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  onboardingSeen: boolean;
  needsSetup: boolean;
  refresh: () => Promise<void>;
  markOnboardingSeen: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Ctx | null>(null);

/** État de connexion partagé par toute l'application (même logique que la version Flutter). */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [onboardingSeen, setOnboardingSeen] = useState(false);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      return;
    }
    const uid = s.user.id;
    // Réseau instable : jusqu'à 3 essais, pour ne jamais rester bloqué sur l'écran de connexion.
    let p: { data: Record<string, unknown> | null; error: unknown } = { data: null, error: null };
    let r: { data: { role: unknown }[] | null; error: unknown } = { data: null, error: null };
    for (let i = 0; i < 3; i++) {
      [p, r] = await Promise.all([
        supabase.from('profiles').select('full_name, avatar_path, status, country_code').eq('id', uid).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', uid),
      ]);
      if (!p.error && !r.error) break;
      await new Promise((res) => setTimeout(res, 800 * (i + 1)));
    }
    setProfile({
      fullName: (p.data?.full_name as string | null) ?? null,
      avatarPath: (p.data?.avatar_path as string | null) ?? null,
      status: (p.data?.status as string | null) ?? 'active',
      roles: (r.data ?? []).map((x) => x.role as string),
      countryCode: (p.data?.country_code as string | null) ?? null,
    });
    // Devise du pays appliquée automatiquement, sauf si l'utilisateur en a choisi une dans Paramètres.
    applyCountryCurrency((p.data?.country_code as string | null) ?? null);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setOnboardingSeen((await AsyncStorage.getItem('onboarding_seen')) === '1');
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      setSession(data.session);
      await loadProfile(data.session).catch(() => undefined);
      setReady(true);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      loadProfile(s).catch(() => undefined);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const value = useMemo<Ctx>(() => {
    const roles = profile?.roles ?? [];
    return {
      ready,
      session,
      profile,
      onboardingSeen,
      needsSetup: !!session && !!profile && (!(profile.fullName ?? '').trim() || !(roles.includes('client') || roles.includes('professional'))),
      refresh: () => loadProfile(session),
      markOnboardingSeen: async () => {
        await AsyncStorage.setItem('onboarding_seen', '1');
        setOnboardingSeen(true);
      },
      signOut: async () => {
        await unregisterPush();
        // Déconnexion garantie : on tente le serveur (3 s max), puis on efface toujours la session du téléphone.
        try {
          await Promise.race([supabase.auth.signOut(), new Promise((res) => setTimeout(res, 3000))]);
        } catch {
          /* réseau absent : on continue */
        }
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        setSession(null);
        setProfile(null);
      },
    };
  }, [ready, session, profile, onboardingSeen, loadProfile]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Ctx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession hors de SessionProvider');
  return ctx;
}
