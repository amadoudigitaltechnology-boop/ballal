import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Dimensions, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, Pressy, styles } from '@/components/ui';
import { MARKET_CATEGORIES } from '@/lib/market';
import { C, F } from '@/lib/theme';

const W = (Dimensions.get('window').width - 16 * 2 - 12) / 2;
const TINTS = ['#EEF3FF', '#FFF1E6', '#ECFDF3', '#FDF2F8', '#F5F3FF', '#FEF9C3', '#E0F2FE', '#F1F5F9'];
const ICON_COLORS = [C.primary, C.accent, '#0E9F6E', '#DB2777', '#7C3AED', '#CA8A04', '#0284C7', '#475569'];

/** Toutes les catégories du Marketplace, plus les Services (artisans). */
export default function Categories() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={[styles.row, { paddingHorizontal: 20, height: 56 }]}>
        <Text style={[styles.h1, { flex: 1, fontSize: 26 }]}>Catégories</Text>
        <Pressy onPress={() => router.push('/market')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border }}>
          <Ionicons name="search" size={20} color={C.text} />
        </Pressy>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {MARKET_CATEGORIES.map((c, i) => (
          <FadeIn key={c.key} index={i}>
            <Pressy
              onPress={() => router.push({ pathname: '/market', params: { cat: c.key } })}
              style={{ width: W, height: 128, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border }}>
              <View style={{ width: 62, height: 62, borderRadius: 20, backgroundColor: TINTS[i % TINTS.length], alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={30} color={ICON_COLORS[i % ICON_COLORS.length]} />
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.text, marginTop: 10 }}>{c.label}</Text>
            </Pressy>
          </FadeIn>
        ))}
        <FadeIn index={MARKET_CATEGORIES.length}>
          <Pressy onPress={() => router.push('/services')} style={{ width: W * 2 + 12, borderRadius: 22, backgroundColor: C.accent, padding: 18, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="construct" size={26} color="#fff" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 16 }}>Services & artisans</Text>
              <Text style={{ color: 'rgba(255,255,255,0.9)', fontFamily: F.medium, fontSize: 12.5 }}>Plombiers, électriciens, coiffeuses, mécaniciens…</Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </Pressy>
        </FadeIn>
      </ScrollView>
    </SafeAreaView>
  );
}
