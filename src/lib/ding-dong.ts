/* ═══════════════════════════════════════════════════════
   DING-DONG FORT — SmartShop v2 (exigence « LE DING DONG
   DOIT ETRE FORT LORS DES SCAN »)

   Web Audio API, aucun fichier audio : double tonalité
   « ding » (988 Hz) → « dong » (659 Hz) avec harmoniques,
   gains élevés (0.9 / 0.8) pour rester audible dans un
   supermarché bruyant, + vibration téléphone (android).
   Débloqué au premier geste utilisateur (policy autoplay).
   ═══════════════════════════════════════════════════════ */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

/** À appeler sur un clic/tap quelconque pour lever le blocage autoplay */
export function unlockDingDong(): void {
  const c = getCtx();
  if (!c) return;
  try {
    const g = c.createGain();
    g.gain.value = 0.0001;
    g.connect(c.destination);
    g.disconnect();
  } catch {
    /* ignore */
  }
}

function tone(
  freq: number,
  start: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
): void {
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  // Enveloppe percussive : attaque immédiate, décroissance naturelle
  gain.gain.setValueAtTime(Math.max(0.001, volume), start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* vibration indisponible */
  }
}

/**
 * DING-DONG FORT de scan réussi — deux notes pleines,
 * harmoniques cristallines, vibration [90, 50, 90].
 */
export function playLoudDingDong(): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  // DING — note haute pleine + harmonique
  tone(988, now, 0.3, 0.9);
  tone(1976, now, 0.16, 0.28);
  // DONG — note basse chaleureuse + harmonique
  tone(659, now + 0.13, 0.36, 0.8);
  tone(1319, now + 0.13, 0.18, 0.22);
  vibrate([90, 50, 90]);
}

/** Scan échoué / produit introuvable — buzz grave distinct (2 coups) */
export function playLoudError(): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(220, now, 0.18, 0.7, 'sawtooth');
  tone(180, now + 0.22, 0.26, 0.7, 'sawtooth');
  vibrate([70, 40, 70, 40, 70]);
}

/** Ajout d'article / action réussie — pop bref et rond */
export function playLoudPop(): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(620, now, 0.09, 0.6);
  tone(930, now + 0.05, 0.07, 0.35);
  vibrate(30);
}

/** Liste terminée / session clôturée — fanfare forte (do-mi-sol-do) */
export function playLoudFanfare(): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    tone(f, now + i * 0.14, 0.34, 0.85);
    tone(f * 2, now + i * 0.14, 0.18, 0.2);
  });
  tone(1568, now + 0.6, 0.55, 0.3);
  vibrate([120, 60, 120]);
}

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — sonnerie d'appel entre pièces
   ═══════════════════════════════════════════════════════════════ */

/** Son de confirmation côté EXPÉDITEUR — appel bien parti */
export function playCallSent(): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(740, now, 0.12, 0.5);
  tone(1108, now + 0.1, 0.16, 0.45);
  vibrate(40);
}

/**
 * SONNERIE de réception d'appel — ding dong classique doux
 * (660 → 880 Hz, le « ding dong » de la maison) ou 3 bips
 * rapides à 880 Hz si URGENT, + vibration longue.
 */
export function playCallRing(urgent = false): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  if (urgent) {
    // Urgent : 3 bips rapides percutants (sawtooth léger pour percer)
    [0, 0.22, 0.44].forEach((d) => {
      tone(880, now + d, 0.16, 0.85, 'triangle');
      tone(1760, now + d, 0.08, 0.25);
    });
    vibrate([200, 100, 200, 100, 200]);
  } else {
    // Ding dong classique à deux notes chaudes
    tone(660, now, 0.3, 0.75);
    tone(1318, now, 0.14, 0.2);
    tone(880, now + 0.3, 0.42, 0.75);
    tone(1760, now + 0.3, 0.18, 0.18);
    vibrate(100);
  }
}

/** Le destinataire a répondu « J'arrive » — clochette encourageante */
export function playCallAnswered(): void {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  tone(988, now, 0.14, 0.6);
  tone(1318, now + 0.13, 0.2, 0.6);
  vibrate([60, 40, 60]);
}
