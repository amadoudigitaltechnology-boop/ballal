import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { gnf, marketPhoto } from '@/lib/market';
import { supabase } from '@/lib/supabase';
import { F } from '@/lib/theme';
import { useCurrency } from '@/lib/money';

type Clip = { id: string; title: string; price_gnf: number; video_path: string };

/** Fil de vidéos courtes des articles, plein écran, défilement vertical. */
export default function Discover() {
  useCurrency();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [clips, setClips] = useState<Clip[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    supabase
      .from('listings')
      .select('id, title, price_gnf, video_path')
      .eq('status', 'active')
      .not('video_path', 'is', null)
      .order('created_at', { ascending: false })
      .limit(40)
      .then(({ data }) => setClips((data as Clip[]) ?? []));
  }, []);
  // FlatList exige un callback stable pour onViewableItemsChanged.
  const [onView] = useState(() => ({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const i = viewableItems[0]?.index;
    if (i != null) setActive(i);
  });
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {clips.length ? (
        <FlatList
          data={clips}
          keyExtractor={(c) => c.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          onViewableItemsChanged={onView}
          viewabilityConfig={{ itemVisiblePercentThreshold: 70 }}
          windowSize={3}
          renderItem={({ item, index }) => <ClipView clip={item} height={height} playing={index === active} />}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
          <Ionicons name="videocam-outline" size={40} color="#fff" />
          <Text style={{ color: '#fff', fontFamily: F.bold, marginTop: 10, textAlign: 'center' }}>Aucune vidéo pour l’instant. Revenez bientôt pour découvrir les vidéos des vendeurs.</Text>
        </View>
      )}
      <Pressable onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 14, backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 20, padding: 8 }}>
        <Ionicons name="chevron-back" size={24} color="#fff" />
      </Pressable>
    </View>
  );
}

function ClipView({ clip, height, playing }: { clip: Clip; height: number; playing: boolean }) {
  const player = useVideoPlayer(marketPhoto(clip.video_path) ?? '', (p) => {
    p.loop = true;
  });
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [playing, player]);
  return (
    <View style={{ height }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />
      <Pressable onPress={() => router.push(`/market/${clip.id}`)} style={{ position: 'absolute', left: 16, right: 16, bottom: 40, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 15 }} numberOfLines={2}>{clip.title}</Text>
          <Text style={{ color: '#93B4FB', fontFamily: F.display, fontSize: 16, marginTop: 2 }}>{gnf(clip.price_gnf)}</Text>
        </View>
        <Ionicons name="bag-handle" size={26} color="#fff" />
      </Pressable>
    </View>
  );
}
