'use client';

/* ═══════════════════════════════════════════════════════════════
   VOICE ANNOUNCEMENTS — cerveau vocal du dashboard (monté une fois)

   1. Bienvenue personnalisé : « Bonjour [Nom], bienvenue sur votre
      espace personnel !… » (nom du compte, à chaque connexion)
   2. Bonjour matinal : à la 1re connexion du jour (avant midi),
      Maellis salue + annonce les rendez-vous/événements du jour
   3. Rappels programmés : écoute SSE `reminder:fire` → annonce
      vocale (sauf MUTE) + toast écrit (toujours) + notification
      navigateur si la permission est accordée
   4. Rattrapage : annonces déclenchées pendant l'absence jouées
      une seule fois à la réouverture (briefing.missedReminders)
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import {
  isVoiceMuted,
  speak,
  speakOnReady,
  greetingByHour,
} from '@/lib/maellis-voice';
import { useAuthStore } from '@/store/auth-store';

const MORNING_KEY = 'mc-morning-greeting';
const SEEN_MISSED_KEY = 'mc-seen-missed-reminders';

interface BriefingItem {
  id: string;
  title?: string;
  text?: string;
  at?: string;
  kind?: string;
  location?: string | null;
}

function hhmm(iso?: string) {
  return iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
}

export function VoiceAnnouncements() {
  const user = useAuthStore((s) => s.user);
  const welcomedRef = useRef(false);

  useEffect(() => {
    if (!user?.householdId || welcomedRef.current) return;
    welcomedRef.current = true;

    let cancelled = false;
    const cleanups: Array<() => void> = [];

    const run = async () => {
      try {
        const res = await fetch('/api/voice/briefing');
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data.success) return;

        const name = data.name as string | null;
        const hour = new Date().getHours();
        const todayKey = new Date().toISOString().slice(0, 10);
        const isMorning = hour < 12;
        const alreadyGreetedToday = localStorage.getItem(MORNING_KEY) === todayKey;

        /* ── 1+2 : bienvenue / bonjour matinal ── */
        const eventsToday: BriefingItem[] = [
          ...(data.appointmentsToday ?? []),
          ...(data.eventsToday ?? []),
        ];

        let announcement: string;
        if (isMorning && !alreadyGreetedToday && name) {
          // Bonjour matinal complet (nom + journée)
          localStorage.setItem(MORNING_KEY, todayKey);
          announcement = `${greetingByHour(hour, name)}, j'espère que vous avez passé une bonne nuit. Je vous souhaite une excellente journée !`;
          const appts = eventsToday.slice(0, 3);
          if (appts.length === 1) {
            const a = appts[0];
            announcement += ` Je vous rappelle que vous avez un rendez-vous aujourd'hui : ${a.title}`;
            if (a.at) announcement += `, prévu à ${hhmm(a.at)}`;
            announcement += '.';
          } else if (appts.length > 1) {
            announcement += ` Vous avez ${appts.length} événements aujourd'hui : `;
            announcement += appts
              .map((a) => `${a.title}${a.at ? ` à ${hhmm(a.at)}` : ''}`)
              .join(', ');
            announcement += '.';
          } else {
            announcement += " Vous n'avez aucun rendez-vous aujourd'hui.";
          }
        } else if (name) {
          // Bienvenue personnalisée à chaque connexion
          announcement = `Bonjour ${name}, bienvenue sur votre espace personnel ! Je suis votre assistant vocal et je suis là pour vous accompagner.`;
        } else {
          announcement = "Bienvenue ! Je suis Maellis, votre assistant vocal.";
        }

        cleanups.push(speakOnReady(announcement, { interrupt: true }));

        /* ── 4 : rattrapage des rappels manqués (une fois) ── */
        const missed: Array<{ id: string; text: string; firedAt: string | null }> =
          data.missedReminders ?? [];
        if (missed.length && !isVoiceMuted()) {
          const seen = localStorage.getItem(SEEN_MISSED_KEY);
          const seenIds = new Set<string>(seen ? JSON.parse(seen) : []);
          const fresh = missed.filter((m) => !seenIds.has(m.id));
          if (fresh.length > 0) {
            setTimeout(() => {
              if (isVoiceMuted()) return;
              const msg =
                fresh.length === 1
                  ? `Pendant votre absence, Maellis a diffusé ce rappel : ${fresh[0].text}.`
                  : `Pendant votre absence, ${fresh.length} rappels ont été diffusés : ${fresh
                      .map((m) => m.text)
                      .join('. ')}.`;
              void speak(msg, { interrupt: false });
              toast('⏰ Rappel(s) diffusé(s) pendant votre absence', {
                description: fresh.map((m) => m.text).join('\n'),
              });
            }, 6500);
            localStorage.setItem(
              SEEN_MISSED_KEY,
              JSON.stringify([...seenIds, ...missed.map((m) => m.id)].slice(-50)),
            );
          }
        }
      } catch {
        // briefing indisponible — pas grave, les SSE prendront le relais
      }
    };

    void run();

    /* ── 3 : écoute SSE des rappels programmés ── */
    const es = new EventSource('/api/sse');
    const onReminderFire = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { text?: string; type?: string };
        const text = data.text ?? 'Rappel';
        // Notification écrite — TOUJOURS (même MUTE actif)
        toast(`⏰ ${text}`, { description: 'Rappel programmé — annonce vocale' });
        // Annonce vocale — si le son est actif
        void speak(`Rappel : ${text}`, { interrupt: true });
        // Notification navigateur (si permission accordée)
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('⏰ Maellis — Rappel', { body: text });
        }
      } catch {
        // payload invalide — ignorer
      }
    };
    es.addEventListener('reminder:fire', onReminderFire as EventListener);

    return () => {
      cancelled = true;
      es.close();
      cleanups.forEach((fn) => fn());
    };
  }, [user?.householdId]);

  return null;
}
