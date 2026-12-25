import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { Text } from '@/components/T';

import { C, F } from '@/lib/theme';

/** Accès au chatbot en haut de l'accueil : icône simple et libellé. */
export function ChatbotButton() {
  return (
    <Pressable onPress={() => router.push('/assistant')} hitSlop={6} style={{ marginLeft: 14, alignItems: 'center' }}>
      <Ionicons name="help-circle-outline" size={23} color={C.text} />
      <Text style={{ fontFamily: F.medium, fontSize: 9.5, color: C.text, marginTop: -1 }}>Chatbot</Text>
    </Pressable>
  );
}
