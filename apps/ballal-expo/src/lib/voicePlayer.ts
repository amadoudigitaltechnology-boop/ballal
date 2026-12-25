// Lecteur UNIQUE pour tous les messages vocaux de l'application.
// Il n'existe qu'un seul lecteur audio : lancer un vocal remplace forcément le précédent,
// donc deux vocaux ne peuvent jamais jouer en même temps.
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useSyncExternalStore } from 'react';

type State = { id: string | null; playing: boolean; currentTime: number; duration: number };
let state: State = { id: null, playing: false, currentTime: 0, duration: 0 };
const listeners = new Set<() => void>();
const emit = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let player: AudioPlayer | null = null;
function get(): AudioPlayer {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 250 });
  player.addListener('playbackStatusUpdate', (s) => {
    if (s.didJustFinish) {
      emit({ playing: false, currentTime: 0 });
      return;
    }
    emit({ playing: !!s.playing, currentTime: s.currentTime ?? 0, duration: s.duration ?? state.duration });
  });
  return player;
}

/** Lance (ou met en pause) le vocal `id`. Tout autre vocal en cours s'arrête aussitôt. */
export function toggleVoice(id: string, url: string) {
  const p = get();
  if (state.id === id) {
    if (state.playing) {
      p.pause();
      emit({ playing: false });
    } else {
      if (state.duration > 0 && state.currentTime >= state.duration - 0.2) p.seekTo(0);
      p.play();
      emit({ playing: true });
    }
    return;
  }
  p.pause();
  emit({ id, playing: true, currentTime: 0, duration: 0 });
  setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
  p.replace({ uri: url });
  p.play();
}

/** Arrête le vocal en cours (avant un enregistrement, en quittant une discussion). */
export function stopVoice() {
  if (player) {
    try {
      player.pause();
    } catch {
      // lecteur indisponible
    }
  }
  if (state.id || state.playing) emit({ id: null, playing: false, currentTime: 0, duration: 0 });
}

/** État de lecture d'un vocal donné (pour son bouton et sa barre de progression). */
export function useVoice(id: string) {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
  const mine = s.id === id;
  return { playing: mine && s.playing, currentTime: mine ? s.currentTime : 0, duration: mine ? s.duration : 0, active: mine };
}
