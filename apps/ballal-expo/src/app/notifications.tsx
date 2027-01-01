import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { Text } from '@/components/T';

import { FadeIn, ScreenHeader, styles } from '@/components/ui';
import { dayLabel, unreadMessages } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { C, F } from '@/lib/theme';

type N = { id: string; type: string; title: string; body: string | null; entity_type: string | null; entity_id: string | null; read_at: string | null; created_at: string };

type Kind = { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; soft: string };
const K = {
  order: { label: 'Commande', icon: 'receipt', color: '#E8213B', soft: '#FFEDEF' },
  course: { label: 'Course', icon: 'bicycle', color: '#0A84FF', soft: '#E8F2FF' },
  message: { label: 'Message', icon: 'chatbubble-ellipses', color: '#00A650', soft: '#E6F7EE' },
  boost: { label: 'Sponsorisé', icon: 'rocket', color: '#7C3AED', soft: '#F1EAFE' },
  badge: { label: 'Badge vérifié', icon: 'shield-checkmark', color: '#0E9F6E', soft: '#E3F8F0' },
  warn: { label: 'Rappel', icon: 'alarm', color: '#D97706', soft: '#FEF3C7' },
  promo: { label: 'Promo', icon: 'flame', color: '#DB2777', soft: '#FCE7F3' },
  gift: { label: 'Parrainage', icon: 'gift', color: '#E8213B', soft: '#FFEDEF' },
  review: { label: 'Avis', icon: 'star', color: '#F5B700', soft: '#FFF6D6' },
  contact: { label: 'Contact', icon: 'mail', color: '#0A84FF', soft: '#E8F2FF' },
  security: { label: 'Sécurité', icon: 'lock-closed', color: '#191919', soft: '#EFEFEF' },
  info: { label: 'Bitiki', icon: 'notifications', color: '#E8213B', soft: '#FFEDEF' },
} satisfies Record<string, Kind>;

/** Chaque notification a sa couleur et son icône selon ce qu'elle annonce. */
function kindOf(n: Pick<N, 'type' | 'title' | 'entity_type'>): Kind {
  const t = (n.title ?? '').toLowerCase();
  if (t.includes('expire') || t.includes('expiré')) return K.warn;
  if (n.entity_type === 'verification_admin') return K.badge;
  if (t.includes('badge') || t.includes('vérifi') || n.entity_type === 'verification' || n.entity_type === 'verification_document') return K.badge;
  if (t.includes('sponsoris') || t.includes('boost') || n.entity_type === 'boost' || n.entity_type === 'professional') return K.boost;
  if (t.includes('course') || t.includes('livreur') || t.includes('livraison') || n.entity_type === 'courier') return K.course;
  if (n.type === 'new_message' || n.entity_type === 'conversation') return K.message;
  if (n.type === 'new_review' || n.type === 'review_reply') return K.review;
  if (n.entity_type === 'contact') return K.contact;
  if (n.type === 'security') return K.security;
  if (n.entity_type === 'promo') return K.promo;
  if (n.entity_type === 'referral') return K.gift;
  if (n.entity_type === 'order' || n.entity_type === 'listing') return K.order;
  return K.info;
}

/** Écran ouvert depuis une notification. */
export function routeOf(n: Pick<N, 'entity_type' | 'entity_id'>): string | null {
  if (n.entity_type === 'order' && n.entity_id) return `/order/${n.entity_id}`;
  if (n.entity_type === 'listing' && n.entity_id) return `/market/${n.entity_id}`;
  if (n.entity_type === 'conversation' && n.entity_id) return `/chat/${n.entity_id}`;
  if (n.entity_type === 'promo') return '/';
  if (n.entity_type === 'referral') return '/invite';
  if (n.entity_type === 'boost') return '/boost';
  if (n.entity_type === 'courier') return '/courier';
  if (n.entity_type === 'verification' || n.entity_type === 'verification_document') return '/verification';
  if (n.entity_type === 'professional') return '/boost';
  if (n.entity_type === 'contact') return '/admin';
  if (n.entity_type === 'verification_admin') return '/admin-verifications';
  return null;
}

/** Notifications : commandes, messages, promos, parrainage. */
export default function Notifications() {
  const { session } = useSession();
  const [items, setItems] = useState<N[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      supabase
        .from('notifications')
        .select('id, type, title, body, entity_type, entity_id, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(60)
        .then(({ data }) => setItems((data ?? []) as N[]));
    }, [session]),
  );

  const unread = (items ?? []).filter((n) => !n.read_at).length;
  const readAll = async () => {
    if (!session || !unread) return;
    const now = new Date().toISOString();
    setItems((v) => (v ?? []).map((n) => ({ ...n, read_at: n.read_at ?? now })));
    await supabase.from('notifications').update({ read_at: now }).eq('user_id', session.user.id).is('read_at', null);
  };
  const [msgs, setMsgs] = useState(0);
  useEffect(() => {
    unreadMessages().then(setMsgs).catch(() => undefined);
  }, []);
  const open = (n: N) => {
    if (!n.read_at) {
      setItems((v) => (v ?? []).map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id).then(() => undefined);
    }
    const r = routeOf(n);
    if (r) router.push(r as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader
        title="Notifications"
        subtitle={unread ? `${unread} non lue${unread > 1 ? 's' : ''}` : 'Vous êtes à jour'}
        right={
          unread ? (
            <Pressable onPress={readAll} hitSlop={8} style={{ paddingHorizontal: 8 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.primary }}>Tout lire</Text>
            </Pressable>
          ) : undefined
        }
      />
      <View style={{ flexDirection: 'row', backgroundColor: '#fff', paddingHorizontal: 8 }}>
        <View style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.text }}>Notifications</Text>
          <View style={{ position: 'absolute', bottom: 0, width: 30, height: 3, borderRadius: 2, backgroundColor: C.primary }} />
        </View>
        <Pressable onPress={() => router.push('/messages')} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingVertical: 12 }}>
          <Text style={{ fontFamily: F.body, fontSize: 15, color: C.muted }}>Messages</Text>
          {msgs ? (
            <View style={{ minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 10.5, color: '#fff' }}>{msgs > 99 ? '99+' : msgs}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      {items === null ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ padding: 12, gap: 8, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', padding: 40 }}>
              <Ionicons name="notifications-outline" size={44} color={C.muted} />
              <Text style={[styles.muted, { marginTop: 10, textAlign: 'center' }]}>Aucune notification pour le moment.</Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const ic = kindOf(item);
            return (
              <FadeIn index={index % 8}>
                <Pressable onPress={() => open(item)} style={[styles.row, { alignItems: 'flex-start', backgroundColor: '#fff', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: item.read_at ? C.border : ic.color, borderLeftWidth: item.read_at ? 1 : 4 }]}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: ic.soft, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={ic.icon} size={20} color={ic.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <View style={styles.row}>
                      <Text numberOfLines={1} style={{ flex: 1, fontFamily: F.bold, fontSize: 14, color: C.text }}>{item.title}</Text>
                      <Text style={[styles.muted, { fontSize: 11 }]}>{dayLabel(item.created_at)}</Text>
                    </View>
                    <View style={{ alignSelf: 'flex-start', backgroundColor: ic.soft, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 1, marginTop: 3 }}>
                      <Text style={{ fontFamily: F.bold, fontSize: 10.5, color: ic.color }}>{ic.label}</Text>
                    </View>
                    {item.body ? <Text style={{ fontFamily: F.medium, fontSize: 13, color: '#475569', marginTop: 4 }}>{item.body}</Text> : null}
                  </View>
                  {!item.read_at ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent, marginLeft: 6, marginTop: 6 }} /> : null}
                </Pressable>
              </FadeIn>
            );
          }}
        />
      )}
    </View>
  );
}
