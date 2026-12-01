// Bandeau « Vérification obligatoire avant le … » pour les vendeurs et livreurs non vérifiés.
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/T';

import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type State = { deadline: Date; days: number; courier: boolean } | null;

export function VerifyBanner({ only }: { only?: 'seller' | 'courier' }) {
  const { session } = useSession();
  const [st, setSt] = useState<State>(null);
  useFocusEffect(
    useCallback(() => {
      const uid = session?.user.id;
      if (!uid) return;
      (async () => {
        const [p, pro, cou] = await Promise.all([
          supabase.from('profiles').select('trial_until').eq('id', uid).maybeSingle(),
          supabase.from('professional_profiles').select('identity_verified, company_verified').eq('user_id', uid).maybeSingle(),
          supabase.from('couriers').select('verified').eq('user_id', uid).maybeSingle(),
        ]);
        const trial = p.data?.trial_until ? new Date(p.data.trial_until as string) : null;
        const sellerTodo = !!pro.data && !(pro.data.identity_verified || pro.data.company_verified) && only !== 'courier';
        const courierTodo = !!cou.data && !cou.data.verified && only !== 'seller';
        if (!trial || (!sellerTodo && !courierTodo)) return setSt(null);
        const deadline = new Date(trial.getTime() + 7 * 86400000);
        setSt({ deadline, days: Math.ceil((deadline.getTime() - Date.now()) / 86400000), courier: courierTodo && !sellerTodo });
      })();
    }, [session, only]),
  );
  if (!st) return null;
  const late = st.days <= 0;
  const urgent = st.days <= 7;
  const date = st.deadline.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return (
    <Pressable
      onPress={() => router.push(st.courier ? '/courier' : '/verification')}
      style={{ marginHorizontal: 16, marginTop: 10, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: late ? '#FEE2E2' : urgent ? '#FFEDD5' : C.primarySoft }}>
      <View style={{ width: 44, alignItems: 'center' }}>
        <Text style={{ fontFamily: F.display, fontSize: 18, color: late ? '#DC2626' : urgent ? C.accent : C.primary }}>{late ? '!' : `J-${st.days}`}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 6 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.text }}>{late ? 'Compte limité : faites-vous vérifier' : `Vérification obligatoire avant le ${date}`}</Text>
        <Text style={{ fontFamily: F.semibold, fontSize: 11.5, color: C.muted, marginTop: 1 }}>
          {late ? (st.courier ? 'Vous ne recevez plus de courses.' : 'Vous ne pouvez plus publier ni recevoir de commandes.') : 'Votre mois gratuit se termine. Obtenez votre badge vérifié.'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.muted} />
    </Pressable>
  );
}
