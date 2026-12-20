'use client';

/* ═══════════════════════════════════════════════════════════════
   SOUND BED — musique de fond + CHEF D'ORCHESTRE audio

   Musique du FOYER (fichier joint par le propriétaire) :
   /audio/ambiance/pastorale-of-white-roses.mp3
   jouée en boucle via HTMLAudioElement.

   Règles du foyer (v11 — remplace l'ancien « ducking ») :
   • la musique tourne EN ARRIÈRE-PLAN pendant la navigation ;
   • elle S'ARRÊTE (fondu court puis pause réelle) dès qu'une autre
     source audio prend la parole :
       – voix de Maellis (annonce TTS)          [maellis-voice-start]
       – écoute/enregistrement micro (assistant, message vocal)
                                                [maellis-audio-pause]
       – YouTube (vidéo ou musique)             [maellis-audio-pause]
       – radio / ambiance sonore                [maellis-audio-pause]
     puis REPREND automatiquement quand la source a terminé ;
   • compteur d'interruptions : si plusieurs sources se chevauchent
     (ex. l'assistante parle pendant que YouTube joue), la musique
     ne revient qu'une fois TOUTES terminées ;
   • volume réglable par le foyer (curseur discret, mémorisé) ;
   • bouton on/off mémorisé ; démarrage au premier geste (autoplay).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { Music, Music2, Volume2 } from 'lucide-react';

const STORE_KEY = 'maellis-music-on';
const VOLUME_KEY = 'maellis-music-volume';
const TRACK_SRC = '/audio/ambiance/pastorale-of-white-roses.mp3';
// Volume par défaut : discret mais audible (le foyer l'ajuste au curseur)
const DEFAULT_VOLUME = 0.18;
const FADE_PAUSE = 400; // fondu de sortie avant pause
const FADE_IN = 2000; // rampe de reprise

export function SoundBed() {
  const [enabled, setEnabled] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);
  const [showVolume, setShowVolume] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tweenRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef = useRef(false);
  const volumeRef = useRef(DEFAULT_VOLUME);
  // Nombre de sources audio actives qui demandent le silence
  const interruptionsRef = useRef(0);

  /* Rampe de volume (HTMLAudioElement n'a pas de scheduling : tween manuel) */
  const rampVolume = (audio: HTMLAudioElement, target: number, duration = 350) => {
    if (tweenRef.current) clearInterval(tweenRef.current);
    const from = audio.volume;
    const t0 = performance.now();
    tweenRef.current = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / duration);
      try {
        audio.volume = from + (target - from) * p;
      } catch {
        /* ignore */
      }
      if (p >= 1 && tweenRef.current) {
        clearInterval(tweenRef.current);
        tweenRef.current = null;
      }
    }, 40);
  };

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    // Préférences mémorisées lues après le rendu initial (microtask) :
    // évite un setState synchrone dans l'effet (react-hooks v6) tout
    // en gardant un premier rendu identique serveur/client.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        setEnabled(localStorage.getItem(STORE_KEY) !== '0');
        const saved = parseFloat(localStorage.getItem(VOLUME_KEY) || '');
        if (Number.isFinite(saved) && saved >= 0 && saved <= 1) {
          setVolume(saved);
          volumeRef.current = saved;
        }
      } catch {
        /* stockage indisponible */
      }
    });
    return () => {
      cancelled = true;
      stoppedRef.current = true;
      if (tweenRef.current) clearInterval(tweenRef.current);
      try {
        audioRef.current?.pause();
      } catch {
        /* déjà arrêté */
      }
      audioRef.current = null;
    };
  }, []);

  const startBed = async () => {
    if (stoppedRef.current || interruptionsRef.current > 0) return;
    try {
      let audio = audioRef.current;
      if (!audio) {
        audio = new Audio(TRACK_SRC);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0; // rampe d'entrée douce
        audioRef.current = audio;
      }
      if (audio.paused) await audio.play().catch(() => {});
      rampVolume(audio, volumeRef.current, FADE_IN);
      setPlaying(true);
    } catch {
      // Lecture refusée — le bouton permettra de retenter
    }
  };

  /* Démarrage au premier geste du visiteur (autoplay policy) */
  useEffect(() => {
    if (!enabled) return;
    const onGesture = () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
      void startBed();
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
     
  }, [enabled]);

  /* ── CHEF D'ORCHESTRE ──
     pause  = une source démarre (voix, micro, YouTube, radio…)
     resume = cette source a terminé ; la musique revient quand
              TOUTES les sources sont terminées (compteur).        */
  useEffect(() => {
    const pauseFor = () => {
      const audio = audioRef.current;
      if (!audio || audio.paused) return;
      rampVolume(audio, 0, FADE_PAUSE);
      window.setTimeout(() => {
        // Annulé entre-temps (reprise demandée) → ne pas couper
        if (interruptionsRef.current > 0) {
          try {
            audio.pause();
          } catch {
            /* ignore */
          }
        }
      }, FADE_PAUSE + 60);
      setPlaying(false);
    };
    const onPause = () => {
      interruptionsRef.current += 1;
      if (interruptionsRef.current === 1) pauseFor();
    };
    const onResume = () => {
      interruptionsRef.current = Math.max(0, interruptionsRef.current - 1);
      if (interruptionsRef.current > 0 || !enabled) return;
      const audio = audioRef.current;
      if (audio && audio.paused) {
        void audio
          .play()
          .then(() => {
            rampVolume(audio, volumeRef.current, FADE_IN);
            setPlaying(true);
          })
          .catch(() => {
            /* reprise refusée — un geste relancera */
          });
      }
    };
    // Nouveau contrat unifié + compat voix TTS (maellis-voice.ts)
    window.addEventListener('maellis-audio-pause', onPause);
    window.addEventListener('maellis-audio-resume', onResume);
    window.addEventListener('maellis-voice-start', onPause);
    window.addEventListener('maellis-voice-end', onResume);
    return () => {
      window.removeEventListener('maellis-audio-pause', onPause);
      window.removeEventListener('maellis-audio-resume', onResume);
      window.removeEventListener('maellis-voice-start', onPause);
      window.removeEventListener('maellis-voice-end', onResume);
    };
     
  }, [enabled]);

  const changeVolume = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolume(clamped);
    volumeRef.current = clamped;
    try {
      localStorage.setItem(VOLUME_KEY, String(clamped));
    } catch {
      /* ignore */
    }
    const audio = audioRef.current;
    if (audio && !audio.paused && interruptionsRef.current === 0) {
      rampVolume(audio, clamped, 200);
    }
  };

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    try {
      localStorage.setItem(STORE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
    const audio = audioRef.current;
    if (!next) {
      // Couper immédiatement (fondu de sortie puis pause)
      stoppedRef.current = true;
      interruptionsRef.current = 0; // repart propre au prochain ON
      if (audio) {
        rampVolume(audio, 0, 600);
        setTimeout(() => {
          try {
            audio.pause();
          } catch {
            /* ignore */
          }
        }, 650);
      }
      setPlaying(false);
    } else {
      stoppedRef.current = false;
      void startBed();
    }
  };

  return (
    <div className="fixed bottom-5 left-4 z-40 flex items-center gap-2">
      {showVolume && (
        <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#12101c]/90 px-4 py-2.5 backdrop-blur-xl">
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-white/50" />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => changeVolume(Number(e.target.value) / 100)}
            aria-label="Volume de la musique de fond"
            className="h-1 w-24 cursor-pointer accent-teal-400"
          />
          <span className="w-8 text-right text-[10px] font-bold text-white/60">
            {Math.round(volume * 100)}%
          </span>
        </div>
      )}
      <button
        onClick={() => setShowVolume((v) => !v)}
        aria-label="Régler le volume de la musique de fond"
        title="Volume de la musique de fond"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/55 text-white/50 backdrop-blur-xl transition-colors hover:text-white/80"
      >
        <Volume2 className="h-4 w-4" />
      </button>
      <button
        onClick={toggle}
        aria-label={enabled ? 'Couper la musique d\u2019ambiance' : 'Activer la musique d\u2019ambiance'}
        title="Musique d'ambiance Maellis"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#12101c]/80 backdrop-blur-xl transition-all hover:bg-[#1a1626]"
      >
        {enabled && playing ? (
          <Music2 className="h-4 w-4 animate-pulse text-[#22e3c0]" />
        ) : (
          <Music className="h-4 w-4 text-white/40" />
        )}
      </button>
    </div>
  );
}
