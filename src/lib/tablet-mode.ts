/* ═══════════════════════════════════════════════════════════════
   MODE TABLETTE ALWAYS-ON (v39) — Sonnette Interne

   La tablette d'une pièce doit rester disponible 24/7 pour
   recevoir les appels :
     • Wake Lock API — l'écran reste allumé ; si le navigateur
       le relâche (onglet minimisé, économiseur), on le re-demande
       dès que la page redevient visible.
     • AudioContext loop silencieux — un oscillateur à gain 0
       recréé toutes les 30 s empêche iOS/Android de suspendre le
       contexte audio : le ding dong et la voix d'Amina sortent
       même après des heures d'inactivité.
     • Plein écran — requestFullscreen() sur geste utilisateur.
     • Écran d'inactivité — l'overlay IdleScreen s'affiche après
       IDLE_AFTER_MIN minutes sans interaction et se dissout dès
       qu'un appel arrive ou qu'on touche l'écran.
   ═══════════════════════════════════════════════════════════════ */

/* ── WAKE LOCK ── */
type WakeLockSentinelLike = {
  addEventListener: (type: string, listener: () => void) => void;
  release: () => Promise<void>;
};

let wakeLock: WakeLockSentinelLike | null = null;

export async function keepScreenOn(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  // Wake Lock API : typée dans les libs TS récentes — cast défensif pour
  // les navigateurs qui ne l'exposent pas (Safari < 16.4).
  const wakeLockApi = (
    navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    }
  ).wakeLock;
  if (!wakeLockApi?.request) return false;
  try {
    if (wakeLock && !('released' in wakeLock)) return true;
    wakeLock = await wakeLockApi.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
      // Ré-acquiert dès que la page redevient visible
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void keepScreenOn();
      }
    });
    return true;
  } catch {
    return false;
  }
}

export function releaseScreenOn(): void {
  void wakeLock?.release().catch(() => {});
  wakeLock = null;
}

/* Re-demande le Wake Lock au retour d'onglet (Chrome le relâche) */
export function bindWakeLockOnVisibility(): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') void keepScreenOn();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => document.removeEventListener('visibilitychange', onVisible);
}

/* ── AUDIO TOUJOURS ACTIF (boucle silencieuse) ── */
let keepAliveTimer: ReturnType<typeof setTimeout> | null = null;

export function keepAudioAlive(): () => void {
  if (typeof window === 'undefined') return () => {};
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return () => {};

  const start = () => {
    try {
      const ctx = new AC();
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0; // silence total — juste pour garder le contexte vivant
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      // On garde UNE seule boucle : le contexte précédent est fermé
      if (keepAliveTimer) clearTimeout(keepAliveTimer);
      keepAliveTimer = setTimeout(() => {
        try {
          void ctx.close();
        } catch {
          /* déjà fermé */
        }
        start();
      }, 30000);
    } catch {
      /* AudioContext indisponible — ding dong tentera de créer le sien */
    }
  };
  start();
  return () => {
    if (keepAliveTimer) clearTimeout(keepAliveTimer);
    keepAliveTimer = null;
  };
}

/* ── PLEIN ÉCRAN ── */
export async function enterFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  try {
    if (document.fullscreenElement) return true;
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}

export function exitFullscreen(): void {
  try {
    if (document.fullscreenElement) void document.exitFullscreen();
  } catch {
    /* ignore */
  }
}

/* ── INACTIVITÉ (pour l'overlay IdleScreen) ──
   v42 : la spec premium fixe la veille à 60 s (l'ancien 90 s
   laissait l'écran portail trop longtemps sur les tablettes
   murales). Overridable par URL ?idle=<sec> (voir use-idle-screen). */
export const IDLE_AFTER_SEC = 60;

/** Events d'interaction qui réinitialisent le compteur d'inactivité */
export const IDLE_RESET_EVENTS: Array<keyof WindowEventMap> = [
  'pointerdown',
  'touchstart',
  'keydown',
  'wheel',
  'mousemove',
];

/** Dernière interaction utilisateur (ms) — maintenue par bindIdleReset */
let lastInteractionAt = Date.now();

export function getIdleSeconds(now: number = Date.now()): number {
  return Math.floor((now - lastInteractionAt) / 1000);
}

/** Écoute les interactions et met à jour lastInteractionAt. Renvoie le cleanup. */
export function bindIdleReset(onActivity?: () => void): () => void {
  const reset = () => {
    lastInteractionAt = Date.now();
    onActivity?.();
  };
  IDLE_RESET_EVENTS.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
  return () => IDLE_RESET_EVENTS.forEach((ev) => window.removeEventListener(ev, reset));
}
