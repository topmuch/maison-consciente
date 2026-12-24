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

/** Nom de l'assistant du foyer (réglage Voix) — évite tout « Maellis » en dur. */
function useAssistantNameRef() {
  const ref = useRef<string>('Maellis');
  useEffect(() => {
    fetch('/api/assistant-name')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.name === 'string' && d.name.trim()) ref.current = d.name.trim();
      })
      .catch(() => {});
  }, []);
  return ref;
}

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
  const assistantNameRef = useAssistantNameRef();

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
        if (isMorning && name) {
          // ── MATIN (avant midi) : TOUJOURS un bonjour personnalisé ──
          // 1re connexion du jour : briefing complet (nuit + journée) ;
          // connexions suivantes : version courte, mais jamais le
          // message générique — le nom et la journée du foyer sont
          // toujours annoncés.
          const firstToday = !alreadyGreetedToday;
          if (firstToday) localStorage.setItem(MORNING_KEY, todayKey);
          announcement = greetingByHour(hour, name);
          if (firstToday) {
            announcement += ", j'espère que vous avez passé une bonne nuit.";
          }
          const appts = eventsToday.slice(0, 3);
          if (appts.length === 1) {
            const a = appts[0];
            announcement += ` Vous avez un rendez-vous aujourd'hui : ${a.title}`;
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
          announcement += ' Je vous souhaite une excellente journée !';
        } else if (name) {
          // ── Après-midi / soir : bienvenue + prochain RDV restant ──
          announcement = `Bonjour ${name}, bienvenue sur votre espace personnel !`;
          const upcoming = eventsToday
            .filter((a) => a.at && new Date(a.at).getTime() > Date.now())
            .slice(0, 1);
          if (upcoming.length === 1) {
            const a = upcoming[0];
            announcement += ` Prochain rendez-vous aujourd'hui : ${a.title}`;
            if (a.at) announcement += ` à ${hhmm(a.at)}`;
          }
          announcement += ' Je suis là pour vous accompagner.';
        } else {
          announcement = `Bienvenue ! Je suis ${assistantNameRef.current}, votre assistant vocal.`;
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
                  ? `Pendant votre absence, ${assistantNameRef.current} a diffusé ce rappel : ${fresh[0].text}.`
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
          new Notification(`⏰ ${assistantNameRef.current} — Rappel`, { body: text });
        }
      } catch {
        // payload invalide — ignorer
      }
    };
    es.addEventListener('reminder:fire', onReminderFire as EventListener);

    /* ── RDV & événements de l'agenda à l'heure (scheduler serveur) ── */
    const onAppointmentFire = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as {
          title?: string;
          location?: string | null;
          date?: string;
          kind?: string;
        };
        const title = data.title ?? 'Rendez-vous';
        const at = data.date ? ` prévu à ${hhmm(data.date)}` : '';
        const where = data.location ? `, à ${data.location}` : '';
        const isBirthday = data.kind === 'birthday';
        const spoken = isBirthday
          ? `Aujourd'hui : ${title} !`
          : `Rendez-vous : ${title}${at}${where}.`;
        // Notification écrite — TOUJOURS (même MUTE actif)
        toast(`📅 ${title}${at}${where}`, {
          description: isBirthday ? 'Anniversaire du foyer' : 'Rendez-vous — annonce vocale',
        });
        // Annonce vocale — si le son est actif
        void speak(spoken, { interrupt: true });
        // Notification navigateur (si permission accordée)
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`📅 ${assistantNameRef.current} — Rendez-vous`, { body: `${title}${at}${where}` });
        }
      } catch {
        // payload invalide — ignorer
      }
    };
    es.addEventListener('appointment:fire', onAppointmentFire as EventListener);

    /* ── AMINA — Notifications vocales (Phase 2) : centre + TTS ── */
    const onAminaSpeak = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as {
          id?: string;
          title?: string;
          message?: string;
          priority?: string;
        };
        const message = data.message ?? '';
        if (!message) return;
        const urgent = data.priority === 'urgent';
        const emoji = urgent ? '🚨' : '🔔';
        const title = data.title ?? 'Amina';
        // Notification écrite — TOUJOURS (même MUTE actif)
        toast(`${emoji} ${title}`, { description: message });
        // Annonce vocale — si le son est actif
        void speak(message, { interrupt: urgent });
        // Marquer comme lue côté serveur (centre)
        if (data.id) {
          void fetch('/api/amina/notifications', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: data.id, isRead: true }),
          }).catch(() => {});
        }
        // Notification navigateur (si permission accordée)
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`${emoji} ${assistantNameRef.current} — ${title}`, { body: message });
        }
      } catch {
        // payload invalide — ignorer
      }
    };
    es.addEventListener('amina:speak', onAminaSpeak as EventListener);

    return () => {
      cancelled = true;
      es.close();
      cleanups.forEach((fn) => fn());
    };
  }, [user?.householdId]);

  return null;
}
