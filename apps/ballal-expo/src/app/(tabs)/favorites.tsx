import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Dimensions, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { Button, FadeIn, styles } from '@/components/ui';
import type { Listing } from '@/lib/market';
import { useSession } from '@/lib/session';
import { useFavorites } from '@/lib/shop';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

const COL = (Dimensions.get('window').width - 16 * 2 - 12) / 2;

/** Mes favoris : les articles mis de côté avec le cœur. */
export default function Favorites() {
  const { session } = useSession();
  const uid = session?.user.id;
  const favs = useFavorites(uid);
  const [items, setItems] = useState<Listing[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      supabase
        .from('favorite_listings')
        .select('created_at, listings(id, seller_id, title, description, price_gnf, old_price_gnf, category, condition, location_name, photos, status, views, created_at, featured_until)')
        .order('created_at', { ascending: false })
        .limit(100)
        .then(({ data }) => {
          setItems(
            (data ?? [])
              .map((r) => (r as unknown as { listings: Record<string, any> | null }).listings)
              .filter((l): l is Record<string, any> => !!l && l.status !== 'removed')
              .map((l) => ({
                id: l.id,
                sellerId: l.seller_id,
                sellerName: 'Vendeur',
                sellerAvatar: null,
                title: l.title,
                description: l.description,
                priceGnf: Number(l.price_gnf),
                oldPriceGnf: l.old_price_gnf ? Number(l.old_price_gnf) : null,
                category: l.category,
                condition: l.condition === 'new' ? 'new' : 'used',
                locationName: l.location_name,
                photos: l.photos ?? [],
                status: l.status,
                views: Number(l.views ?? 0),
                createdAt: l.created_at,
                featured: !!l.featured_until && new Date(l.featured_until) > new Date(),
              })),
          );
        });
    }, [uid]),
  );

  const shown = (items ?? []).filter((l) => favs.has(l.id));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 20, height: 56 }]}>
        <Text style={[styles.h1, { flex: 1, fontSize: 26 }]}>Mes favoris</Text>
      </View>
      {items === null ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : !shown.length ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, paddingBottom: 120 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: '#FFE4E6', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="heart-outline" size={46} color="#F43F5E" />
          </View>
          <Text style={[styles.h2, { marginTop: 14 }]}>Aucun favori pour l’instant</Text>
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 6 }]}>Touchez le cœur sur un article pour le retrouver ici.</Text>
          <Button label="Parcourir les articles" icon="storefront" onPress={() => router.push('/market')} style={{ marginTop: 18, alignSelf: 'stretch' }} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {shown.map((l, i) => (
            <FadeIn key={l.id} index={i % 6}>
              <ListingCard item={l} width={COL} />
            </FadeIn>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
