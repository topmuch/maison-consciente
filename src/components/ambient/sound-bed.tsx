'use client';

/* ═══════════════════════════════════════════════════════════════
   SOUND BED — musique de fond douce pendant la navigation

   Nappe ambiante GÉNÉRÉE en WebAudio (aucun fichier audio) :
   • 2 sinus graves légèrement désaccordés (La2 + Mi3) filtrés
   • LFO lent sur le filtre → respiration
   • Notes « cloche » pentatoniques discrètes toutes les 6-10 s

   Comportements demandés par le foyer :
   • tourne EN ARRIÈRE-PLAN pendant toute la navigation (monté
     une seule fois dans la vue — les changements de rubrique ne
     l'interrompent pas) ;
   • DUCKING : baisse automatiquement quand la voix de Maellis
     annonce (événement maellis-voice-start) et remonte après ;
   • bouton discret pour coupler/réactiver (mémorisé) ;
   • volume discret mais audible (0.18) pour rester présent sans gêner.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { Music, Music2 } from 'lucide-react';

const STORE_KEY = 'maellis-music-on';
// Volume de croisière relevé à la demande du foyer (0.05 était inaudible)
const BASE_GAIN = 0.18;
const DUCK_GAIN = 0.045;

export function SoundBed() {
  const [enabled, setEnabled] = useState(true);
  const [playing, setPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const stoppedRef = useRef(false);
  const bellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(STORE_KEY) !== '0');
    } catch {
      /* stockage indisponible */
    }
    return () => {
      stoppedRef.current = true;
      if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
      try {
        void ctxRef.current?.close();
      } catch {
        /* déjà fermé */
      }
    };
  }, []);

  const scheduleBell = (ctx: AudioContext, out: GainNode) => {
    if (stoppedRef.current) return;
    const delay = 6000 + Math.random() * 4000;
    bellTimerRef.current = setTimeout(() => {
      try {
        // Notes pentatoniques douces (La mineur)
        const notes = [220, 261.63, 293.66, 329.63, 392];
        const freq = notes[Math.floor(Math.random() * notes.length)];
        const t = ctx.currentTime + 0.05;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.35, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 2.4);
      } catch {
        /* ignore */
      }
      scheduleBell(ctx, out);
    }, delay);
  };

  const startBed = async () => {
    if (stoppedRef.current || ctxRef.current) return;
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      ctxRef.current = ctx;

      const master = ctx.createGain();
      master.gain.value = 0; // rampe d'entrée douce
      master.connect(ctx.destination);
      masterRef.current = master;

      // Filtre passe-bas respirant
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.7;
      filter.connect(master);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.06; // ~16 s de cycle
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();

      // Nappe : 2 sinus graves légèrement désaccordés
      const padVoices = [
        { freq: 110, type: 'sine' as OscillatorType, gain: 0.5 },
        { freq: 164.81, type: 'sine' as OscillatorType, gain: 0.32 },
        { freq: 110.6, type: 'triangle' as OscillatorType, gain: 0.1 },
      ];
      for (const v of padVoices) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = v.type;
        osc.frequency.value = v.freq;
        g.gain.value = v.gain;
        osc.connect(g);
        g.connect(filter);
        osc.start();
      }

      // Rampe d'entrée puis volume de croisière
      const t = ctx.currentTime;
      master.gain.setValueAtTime(0, t);
      master.gain.linearRampToValueAtTime(BASE_GAIN, t + 3);

      scheduleBell(ctx, master);
      setPlaying(true);
    } catch {
      // AudioContext refusé — le bouton permettra de retenter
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
      const ctx = ctxRef.current;
      const master = masterRef.current;
      if (!ctx || !master) return;
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
        master.gain.linearRampToValueAtTime(level, ctx.currentTime + 0.35);
      } catch {
        /* ignore */
      }
    };
    const onStart = () => duck(DUCK_GAIN);
    const onEnd = () => duck(BASE_GAIN);
    window.addEventListener('maellis-voice-start', onStart);
    window.addEventListener('maellis-voice-end', onEnd);
    return () => {
      window.removeEventListener('maellis-voice-start', onStart);
      window.removeEventListener('maellis-voice-end', onEnd);
    };
  }, []);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    try {
      localStorage.setItem(STORE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (!next) {
      // Couper immédiatement
      stoppedRef.current = true;
      if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
      try {
        masterRef.current?.gain.linearRampToValueAtTime(0, ctxRef.current?.currentTime || 0);
        setTimeout(() => void ctxRef.current?.close().catch(() => {}), 600);
      } catch {
        /* ignore */
      }
      ctxRef.current = null;
      masterRef.current = null;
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
