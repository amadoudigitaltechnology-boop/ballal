import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { brandGradient } from '@/lib/theme';

/** Pastille de l'assistance Bitiki : casque sur le dégradé de la marque. */
export function SupportAvatar({ size = 30, ring = false }: { size?: number; ring?: boolean }) {
  return (
    <LinearGradient
      colors={brandGradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2 : 0, borderColor: 'rgba(255,255,255,0.85)' }}>
      <Ionicons name="headset" size={size * 0.52} color="#fff" />
    </LinearGradient>
  );
}
