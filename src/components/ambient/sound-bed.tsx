'use client';

/* ═══════════════════════════════════════════════════════════════
   SOUND BED — musique de fond pendant la navigation

   Musique du FOYER (fichier joint par le propriétaire) :
   /audio/ambiance/pastorale-of-white-roses.mp3
   jouée en boucle via HTMLAudioElement (remplace l'ancienne nappe
   WebAudio synthétisée).

   Comportements conservés :
   • tourne EN ARRIÈRE-PLAN pendant toute la navigation (monté
     une seule fois dans la vue — les changements de rubrique ne
     l'interrompent pas) ;
   • DUCKING : baisse automatiquement quand la voix de Maellis
     annonce (événement maellis-voice-start) et remonte après ;
   • bouton discret pour coupler/réactiver (mémorisé) ;
   • volume discret mais audible (0.18) pour rester présent sans gêner ;
   • démarrage au premier geste du visiteur (autoplay policy).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { Music, Music2 } from 'lucide-react';

const STORE_KEY = 'maellis-music-on';
const TRACK_SRC = '/audio/ambiance/pastorale-of-white-roses.mp3';
// Volume de croisière relevé à la demande du foyer (0.05 était inaudible)
const BASE_GAIN = 0.18;
const DUCK_GAIN = 0.045;

export function SoundBed() {
  const [enabled, setEnabled] = useState(true);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tweenRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef = useRef(false);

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
    try {
      setEnabled(localStorage.getItem(STORE_KEY) !== '0');
    } catch {
      /* stockage indisponible */
    }
    return () => {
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
    if (stoppedRef.current) return;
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
      rampVolume(audio, BASE_GAIN, 2500);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  /* Ducking : la voix annonce → la musique baisse puis remonte */
  useEffect(() => {
    const duck = (level: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      rampVolume(audio, level, 350);
    };
    const onStart = () => duck(DUCK_GAIN);
    const onEnd = () => duck(BASE_GAIN);
    window.addEventListener('maellis-voice-start', onStart);
    window.addEventListener('maellis-voice-end', onEnd);
    return () => {
      window.removeEventListener('maellis-voice-start', onStart);
      window.removeEventListener('maellis-voice-end', onEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  if (!enabled && !playing) {
    return (
      <button
        onClick={toggle}
        aria-label="Activer la musique d'ambiance"
        title="Musique d'ambiance"
        className="fixed bottom-5 left-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/55 text-white/50 backdrop-blur-xl transition-colors hover:text-white/80"
      >
        <Music className="h-4 w-4" />
      </button>
    );
  }

  return (
    <button
      onClick={toggle}
      aria-label={enabled ? 'Couper la musique d\u2019ambiance' : 'Activer la musique d\u2019ambiance'}
      title="Musique d'ambiance Maellis"
      className="fixed bottom-5 left-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#12101c]/80 backdrop-blur-xl transition-all hover:bg-[#1a1626]"
    >
      <Music2
        className="h-4 w-4 animate-pulse"
        style={{ color: playing ? '#22e3c0' : 'rgba(255,255,255,0.4)' }}
      />
    </button>
  );
}
