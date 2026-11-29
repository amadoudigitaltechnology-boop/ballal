import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Text, View } from 'react-native';

import { Pressy } from '@/components/ui';
import { C, F } from '@/lib/theme';

/** Bouton « Chatbot » toujours visible en haut : avatar avec halo qui pulse + libellé. */
export function ChatbotButton() {
  const pulse = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1300, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(2200),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Pressy onPress={() => router.push('/assistant')} style={{ marginLeft: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#EEF3FF', borderRadius: 999, paddingLeft: 3, paddingRight: 11, height: 36 }}>
        <View>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 30,
              height: 30,
              borderRadius: 15,
              backgroundColor: C.primary,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
            }}
          />
          <Image source={require('../../assets/agent.png')} style={{ width: 30, height: 30, borderRadius: 15 }} />
          <View style={{ position: 'absolute', right: -1, bottom: -1, width: 10, height: 10, borderRadius: 5, backgroundColor: '#22C55E', borderWidth: 2, borderColor: '#EEF3FF' }} />
        </View>
        <Text style={{ marginLeft: 7, fontFamily: F.bold, fontSize: 13, color: C.primary }}>Chatbot</Text>
      </View>
    </Pressy>
  );
}
