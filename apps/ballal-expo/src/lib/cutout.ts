import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Native = { cutout(uri: string): Promise<string> };
const Native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('BitikiCutout') : null;

/** Détourage gratuit sur le téléphone (Android). Renvoie null si indisponible. */
export async function localCutout(uri: string): Promise<string | null> {
  if (!Native) return null;
  return Native.cutout(uri);
}
