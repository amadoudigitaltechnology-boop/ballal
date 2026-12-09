// Un seul message vocal à la fois : quand un vocal démarre, celui qui jouait s'arrête.
type Pausable = { pause: () => void };
let current: Pausable | null = null;

export function takeAudioFocus(p: Pausable) {
  if (current && current !== p) {
    try {
      current.pause();
    } catch {
      // lecteur déjà libéré
    }
  }
  current = p;
}

export function releaseAudioFocus(p: Pausable) {
  if (current === p) current = null;
}

/** Arrête le vocal en cours (avant un enregistrement, en quittant la discussion). */
export function stopAudio() {
  if (current) {
    try {
      current.pause();
    } catch {
      // déjà libéré
    }
    current = null;
  }
}
