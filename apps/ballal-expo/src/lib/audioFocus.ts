// Un seul message vocal à la fois : quand un vocal démarre, tous les autres s'arrêtent.
type Pausable = { pause: () => void };
const players = new Set<Pausable>();
let current: Pausable | null = null;

function pauseSafe(p: Pausable) {
  try {
    p.pause();
  } catch {
    // lecteur déjà libéré
  }
}

/** Enregistre un lecteur et met en pause tous les autres. À appeler juste avant play(), et dès qu'un lecteur se met à jouer. */
export function takeAudioFocus(p: Pausable) {
  players.add(p);
  players.forEach((o) => {
    if (o !== p) pauseSafe(o);
  });
  current = p;
}

export function releaseAudioFocus(p: Pausable) {
  players.delete(p);
  if (current === p) current = null;
}

/** Arrête tous les vocaux (avant un enregistrement, en quittant la discussion). */
export function stopAudio() {
  players.forEach(pauseSafe);
  current = null;
}
