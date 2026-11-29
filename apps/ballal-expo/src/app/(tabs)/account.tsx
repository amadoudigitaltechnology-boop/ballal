import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { useSession } from '@/lib/session';
import { C, F, brandGradient } from '@/lib/theme';

type Row = { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; sub?: string; href: Href };

/** Mon compte : commandes, Espace vendeur, profil, paramètres et aide. */
export default function Account() {
  const { session, profile, signOut } = useSession();
  const isPro = !!profile?.roles.includes('professional');
  const name = profile?.fullName || 'Mon compte';

  const isAdmin = !!profile?.roles.some((r) => r === 'admin' || r === 'super_admin');
  const groups: { title: string; rows: Row[] }[] = [
    ...(isAdmin
      ? [{ title: 'Administration', rows: [{ icon: 'stats-chart-outline', color: '#7C3AED', label: 'Tableau de bord', sub: 'Utilisateurs, ventes, boosts, vérifications', href: '/admin' } as Row] }]
      : []),
    {
      title: 'Achats',
      rows: [
        { icon: 'receipt-outline', color: C.primary, label: 'Mes commandes', sub: 'Suivre mes achats', href: '/orders' },
        { icon: 'heart-outline', color: '#F43F5E', label: 'Mes favoris', sub: 'Articles mis de côté', href: '/favorites' },
        { icon: 'chatbubble-ellipses-outline', color: '#0E9F6E', label: 'Messages', sub: 'Vendeurs et professionnels', href: '/messages' },
      ],
    },
    {
      title: 'Vendre et proposer mes services',
      rows: isPro
        ? [
            { icon: 'storefront-outline', color: C.accent, label: 'Espace vendeur', sub: 'Produits, commandes, statistiques', href: '/seller' },
            { icon: 'briefcase-outline', color: C.primary, label: 'Mon profil professionnel', sub: 'Métier, photos, contacts', href: '/pro-edit' },
            { icon: 'shield-checkmark-outline', color: '#0E9F6E', label: 'Badge vérifié', sub: 'Être recommandé en priorité', href: '/verification' },
          ]
        : [{ icon: 'storefront-outline', color: C.accent, label: 'Devenir vendeur ou pro', sub: 'Vendez ou proposez vos services', href: '/support' }],
    },
    {
      title: 'Compte',
      rows: [
        { icon: 'lock-closed-outline', color: '#7C3AED', label: 'Mot de passe', href: '/new-password' },
        { icon: 'settings-outline', color: '#475569', label: 'Paramètres', sub: 'Aide, informations légales', href: '/settings' },
      ],
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <FadeIn>
          <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ margin: 16, borderRadius: 22, padding: 14, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)' }}>
              <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 20 }}>{name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text numberOfLines={1} style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 19 }}>{name}</Text>
              <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)', fontFamily: F.medium, fontSize: 13 }}>{session?.user.email}</Text>
              <View style={[styles.row, { alignSelf: 'flex-start', marginTop: 8, backgroundColor: isPro ? C.accent : 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }]}>
                <Ionicons name={isPro ? 'storefront' : 'bag-handle'} size={12} color="#fff" />
                <Text style={{ marginLeft: 5, color: '#fff', fontFamily: F.heavy, fontSize: 11.5 }}>{isPro ? 'Vendeur' : 'Client'}</Text>
              </View>
            </View>
          </LinearGradient>
        </FadeIn>

        {groups.map((g, gi) => (
          <FadeIn key={g.title} index={gi + 1} style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <Text style={{ fontFamily: F.bold, color: C.muted, fontSize: 12.5, marginBottom: 8, marginLeft: 4 }}>{g.title.toUpperCase()}</Text>
            <View style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.border, overflow: 'hidden' }}>
              {g.rows.map((r, i) => (
                <Pressy key={r.label} onPress={() => router.push(r.href)} style={[styles.row, { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }]}>
                  <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: `${r.color}18`, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={r.icon} size={20} color={r.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text }}>{r.label}</Text>
                    {r.sub ? <Text style={[styles.muted, { fontSize: 12 }]}>{r.sub}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Pressy>
              ))}
            </View>
          </FadeIn>
        ))}

        <Pressable
          onPress={() => Alert.alert('Se déconnecter', 'Voulez-vous vous déconnecter ?', [{ text: 'Annuler', style: 'cancel' }, { text: 'Se déconnecter', style: 'destructive', onPress: signOut }])}
          style={[styles.row, { marginHorizontal: 16, justifyContent: 'center', height: 46, borderRadius: 16, borderWidth: 1.5, borderColor: C.danger }]}>
          <Ionicons name="log-out-outline" size={20} color={C.danger} />
          <Text style={{ marginLeft: 8, fontFamily: F.bold, fontSize: 15, color: C.danger }}>Se déconnecter</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
