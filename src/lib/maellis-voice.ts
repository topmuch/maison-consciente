'use client';

import { useEffect, useState } from 'react';

/* ═══════════════════════════════════════════════════════════════
   MAELLIS VOICE CORE — noyau vocal partagé (dashboard + QR)

   - État MUTE partagé (localStorage + événement custom) :
     le mute coupe la VOIX uniquement, jamais les notifications
     écrites (toasts + centre de notifications).
   - speak() : synthèse vocale navigateur (Web Speech API),
     attente des voix, annulation propre.
   - speakOnReady() : lance une annonce dès que possible ; si le
     navigateur bloque l'autoplay audio (pas encore d'interaction),
     rejoue au premier clic/touche n'importe où sur la page.
   ═══════════════════════════════════════════════════════════════ */

export const VOICE_MUTED_KEY = 'mc-voice-muted';

/* ── État MUTE global (synchronisé entre tous les composants) ── */
export function isVoiceMuted(): boolean {
  try {
    return localStorage.getItem(VOICE_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setVoiceMuted(muted: boolean) {
  try {
    localStorage.setItem(VOICE_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // localStorage indisponible (mode privé) — état juste pour cette page
  }
  window.dispatchEvent(new CustomEvent('mc-voice-muted', { detail: muted }));
}

export function useVoiceMutedState(): boolean {
  const [muted] = useStateSafe(false);
  return muted;
}

/* ── Hook interne : état mute réactif ── */
function useStateSafe(initial: boolean) {
  const [muted, setMuted] = useState(initial);
  useEffect(() => {
    // Lecture localStorage hors rendu (évite un setState synchrone en effet)
    const raf = requestAnimationFrame(() => setMuted(isVoiceMuted()));
    const onToggle = (e: Event) => setMuted(Boolean((e as CustomEvent).detail));
    window.addEventListener('mc-voice-muted', onToggle);
    window.addEventListener('storage', onToggle);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('mc-voice-muted', onToggle);
      window.removeEventListener('storage', onToggle);
    };
  }, []);
  return [muted, setMuted] as const;
}

export interface SpeakOptions {
  lang?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  /** Interrompt l'annonce en cours avant de parler */
  interrupt?: boolean;
  /** N'annonce rien si le MUTE est actif (défaut : vrai) */
  respectMute?: boolean;
  /** Ding-dong avant l'annonce (défaut : vrai — demandé par le foyer) */
  chime?: boolean;
}

/* ── AudioContext partagé (ding-dong + ducking) ── */
let sharedAudioCtx: AudioContext | null = null;
function getSharedAudioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor();
    if (sharedAudioCtx.state === "suspended") void sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Ding-dong PERCUTANT (La5 → Mi5, WebAudio synthétisé — aucun fichier)
 * joué avant chaque annonce vocale, notamment au SCAN des QR : le foyer
 * l'a demandé FORT — double couche (triangle riche + octave éclat) au
 * volume quasi maximal pour rester audible dans une pièce animée.
 * Résout après ~420 ms.
 */
async function playChime(): Promise<void> {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.02;
    const notes = [880, 659.25];
    notes.forEach((freq, i) => {
      const t = t0 + i * 0.2;
      // Couche 1 — note principale FORTE (triangle, harmoniques riches)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1.0, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.32, t + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.95);
      // Couche 2 — octave supérieure (éclat métallique, sine)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.value = freq * 2;
      gain2.gain.setValueAtTime(0, t);
      gain2.gain.linearRampToValueAtTime(0.4, t + 0.012);
      gain2.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(t);
      osc2.stop(t + 0.55);
    });
    await new Promise((r) => setTimeout(r, 420));
  } catch {
    // Chime impossible (autoplay strict…) — on parle quand même
  }
}

/* Attends que les voix du navigateur soient chargées (Chrome async) */
let voicesReady: Promise<boolean> | null = null;
function ensureVoices(): Promise<boolean> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve(false);
  if (voicesReady) return voicesReady;
  voicesReady = new Promise((resolve) => {
    const existing = window.speechSynthesis.getVoices();
    if (existing.length) return resolve(true);
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve(window.speechSynthesis.getVoices().length > 0);
      }
    };
    window.speechSynthesis.addEventListener('voiceschanged', finish, { once: true });
    setTimeout(finish, 1200);
  });
  return voicesReady;
}

/**
 * Prononce un texte à voix haute. Retourne true si la synthèse a
 * démarré, false si impossible (MUTE, non supporté, doublon récent).
 *
 * Anti-boucle :
 * - chaque nouvelle annonce ANNULE la précédente (une seule voix) ;
 * - le même texte répété à moins de 45 s d'intervalle est ignoré ;
 * - la promesse résout dès que la voix démarre (onstart), pas après
 *   un timer arbitraire — c'était la cause des annonces répétées.
 */
const lastSpoken: { text: string; at: number } = { text: '', at: 0 };
const DEDUPE_MS = 45_000;

export async function speak(text: string, opts: SpeakOptions = {}): Promise<boolean> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  if (opts.respectMute !== false && isVoiceMuted()) return false;
  const clean = text.trim();
  if (!clean) return false;

  // Dédoublonnage : même annonce très rapprochée → on ne répète pas
  const now = Date.now();
  if (clean === lastSpoken.text && now - lastSpoken.at < DEDUPE_MS) return false;
  lastSpoken.text = clean;
  lastSpoken.at = now;

  await ensureVoices();
  // Une seule voix à la fois : l'annonce en cours est remplacée
  window.speechSynthesis.cancel();

  // Ding-dong avant l'annonce (désactivable via opts.chime === false)
  if (opts.chime !== false) {
    await playChime();
  }
  // Ducking : la musique de fond baisse pendant la voix, remonte après
  const duckOn = () => window.dispatchEvent(new CustomEvent("maellis-voice-start"));
  const duckOff = () => window.dispatchEvent(new CustomEvent("maellis-voice-end"));
  duckOn();

  return new Promise((resolve) => {
    try {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = opts.lang ?? "fr-FR";
      utter.rate = opts.rate ?? 1.0;
      utter.pitch = opts.pitch ?? 1.0;
      utter.volume = opts.volume ?? 1.0;
      const voices = window.speechSynthesis.getVoices();
      const fr = voices.find((v) => v.lang?.toLowerCase().startsWith("fr"));
      if (fr) utter.voice = fr;
      let started = false;
      let ended = false;
      const finishDuck = () => {
        if (!ended) {
          ended = true;
          duckOff();
        }
      };
      utter.onstart = () => {
        started = true;
        resolve(true);
      };
      utter.onend = () => {
        finishDuck();
        if (!started) resolve(true);
      };
      utter.onerror = () => {
        finishDuck();
        if (!started) resolve(false);
      };
      window.speechSynthesis.speak(utter);
      // Filet de sécurité : si rien n'a démarré après 4 s (autoplay
      // bloqué), on libère la promesse sans réessayer en boucle.
      setTimeout(() => {
        finishDuck();
        if (!started) resolve(window.speechSynthesis.speaking || window.speechSynthesis.pending);
      }, 4000);
    } catch {
      duckOff();
      resolve(false);
    }
  });
}

/**
 * Annonce « à la première occasion » : tente immédiatement ; si le
 * navigateur bloque (pas d'interaction utilisateur encore), mémorise
 * et rejoue au premier clic/touche n'importe où sur la page.
 * Retourne une fonction de nettoyage.
 */
export function speakOnReady(text: string, opts: SpeakOptions = {}): () => void {
  let attempts = 0;
  let done = false;

  const cleanup = () => {
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
  };

  const tryPlay = () => {
    if (done || attempts >= 2 || isVoiceMuted()) {
      done = true;
      cleanup();
      return;
    }
    attempts++;
    void speak(text, opts).then((ok) => {
      if (ok) {
        done = true;
        cleanup();
      }
    });
  };

  const onGesture = () => tryPlay();

  void tryPlay();
  // Si l'autoplay est bloqué, le premier geste (clic n'importe où) déclenche la voix
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
  // Nettoyage au bout de 60 s max — jamais de re-speak en boucle
  const timer = setTimeout(() => {
    done = true;
    cleanup();
  }, 60000);
  return () => {
    clearTimeout(timer);
    cleanup();
  };
}

/* ── Helpers de messages ── */
export function welcomeMessage(name: string | null, where?: string | null): string {
  if (name) {
    return `Bonjour ${name}, bienvenue sur votre espace personnel ! Je suis votre assistant vocal et je suis là pour vous accompagner.`;
  }
  return where
    ? `Bienvenue ! Je suis Maellis, l'assistant vocal de ${where}. Posez-moi vos questions ou écoutez les annonces de la maison.`
    : "Bienvenue ! Je suis Maellis, votre assistant vocal.";
}

export function greetingByHour(hour: number, name: string): string {
  const salut = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  return `${salut} ${name}`;
}
