// Carte de la boutique (OpenStreetMap) avec un bouton vers Google Maps.
import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, View } from 'react-native';
import { LiveMap } from '@/components/LiveMap';
import { Text } from '@/components/T';
import { styles } from '@/components/ui';
import { C, F } from '@/lib/theme';

export function ShopMap({ place, title = 'Localisation de la boutique', onEdit }: { place: string; title?: string; onEdit?: () => void }) {
  const q = place.trim();
  if (!q) return null;
  return (
    <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: C.border }}>
      <LiveMap dest={q} height={170} />
      <View style={[styles.row, { padding: 12 }]}>
        <Ionicons name="location" size={17} color={C.primary} />
        <View style={{ flex: 1, marginLeft: 6 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.text }}>{title}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{q}</Text>
        </View>
        {onEdit ? (
          <Pressable onPress={onEdit} hitSlop={8} style={{ marginRight: 14 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.text }}>Modifier</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`)} hitSlop={8}>
          <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.primary }}>Itinéraire</Text>
        </Pressable>
      </View>
    </View>
  );
}
