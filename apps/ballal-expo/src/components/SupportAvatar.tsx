import { Image } from 'expo-image';

import { people } from '@/lib/theme';

/** Avatar de l'assistante Bitiki : conseillère au casque-micro. */
export function SupportAvatar({ size = 30, ring = false }: { size?: number; ring?: boolean }) {
  return (
    <Image
      source={people.aicha_ai}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring ? 2 : 0, borderColor: '#fff' }}
      contentFit="cover"
      accessibilityLabel="Assistante Bitiki"
    />
  );
}
