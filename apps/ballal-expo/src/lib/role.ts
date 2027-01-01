// Rôle du compte (client, vendeur, livreur). Les anciens comptes n'ont pas le rôle dans leurs métadonnées :
// on le déduit alors de la base (fiche livreur ou profil professionnel).
import { useEffect, useState } from 'react';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export type Role = 'client' | 'seller' | 'courier';
const cache = new Map<string, Role>();

export function useRole(): Role | null {
  const { session } = useSession();
  const uid = session?.user.id;
  const meta = (session?.user.user_metadata as { role?: string } | undefined)?.role;
  const fromMeta: Role | null = meta === 'courier' || meta === 'seller' || meta === 'client' ? meta : null;
  const [derived, setDerived] = useState<Role | null>(() => (uid ? (cache.get(uid) ?? null) : null));
  useEffect(() => {
    if (!uid || fromMeta || cache.has(uid)) return;
    let live = true;
    Promise.all([
      supabase.from('couriers').select('user_id').eq('user_id', uid).maybeSingle(),
      supabase.from('professional_profiles').select('user_id').eq('user_id', uid).maybeSingle(),
    ]).then(([c, p]) => {
      const r: Role = p.data ? 'seller' : c.data ? 'courier' : 'client';
      cache.set(uid, r);
      if (live) setDerived(r);
    });
    return () => {
      live = false;
    };
  }, [uid, fromMeta]);
  if (!uid) return null;
  return fromMeta ?? derived ?? cache.get(uid) ?? null;
}
