import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

/**
 * Photo prête à l'envoi : 1280 px maximum, JPEG compressé (≈ 100 à 250 Ko au lieu de plusieurs Mo).
 * Les images s'affichent ainsi vite, même en 3G. En cas d'échec, la photo d'origine est conservée.
 */
export async function optimizePhoto(uri: string, max = 1280): Promise<{ uri: string; mime: string }> {
  if (Platform.OS === 'web') return { uri, mime: 'image/jpeg' };
  try {
    let img = await ImageManipulator.manipulate(uri).renderAsync();
    // Réduction seulement si la photo est plus grande que nécessaire (jamais d'agrandissement).
    if (Math.max(img.width, img.height) > max) {
      const ctx = ImageManipulator.manipulate(uri);
      ctx.resize(img.width >= img.height ? { width: max } : { height: max });
      img = await ctx.renderAsync();
    }
    const out = await img.saveAsync({ compress: 0.72, format: SaveFormat.JPEG });
    return { uri: out.uri, mime: 'image/jpeg' };
  } catch {
    return { uri, mime: 'image/jpeg' };
  }
}

/** Les fichiers ont un nom unique (jamais réécrits) : le téléphone et le CDN peuvent les garder un an. */
export const IMMUTABLE_CACHE = '31536000';

/** Précharge des images en arrière-plan (mémoire + disque) pour un affichage instantané. */
/** Mode économie de données : pas de préchargement ni de défilement automatique des photos. */
let DATA_SAVER = false;
AsyncStorage.getItem('bitiki_data_saver').then((v) => {
  DATA_SAVER = v === '1';
});
export const dataSaver = () => DATA_SAVER;
export async function setDataSaver(on: boolean) {
  DATA_SAVER = on;
  await AsyncStorage.setItem('bitiki_data_saver', on ? '1' : '0').catch(() => undefined);
}

export function prefetch(urls: (string | null | undefined)[]) {
  if (DATA_SAVER) return;
  const list = urls.filter((u): u is string => !!u);
  if (list.length) Image.prefetch(list, 'memory-disk').catch(() => undefined);
}
