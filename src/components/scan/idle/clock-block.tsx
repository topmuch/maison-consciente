'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 2 — WIDGET HORLOGE (v42 veille premium)

   Heure géante lisible de loin (Sora weight 300, 120 px en
   paysage), jour de la semaine en majuscules + date complète.
   Mode nuit : chiffres « veilleuse » ambre #FFB347 à 96 px
   (géré par idle-screen.css + html.night-mode).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';

export function ClockBlock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const time = now
    ? now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : '--:--';
  const weekday = now
    ? now.toLocaleDateString('fr-FR', { weekday: 'long' }).toUpperCase()
    : '';
  const date = now
    ? now
        .toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
        .replace(/^./, (c) => c.toUpperCase())
    : '';

  return (
    <div className="idle-clock idle-anim idle-anim-2">
      <p className="idle-clock-weekday">{weekday}</p>
      <p className="idle-clock-time" style={{ fontFamily: 'var(--font-sora), Sora, sans-serif' }}>
        {time}
      </p>
      <p className="idle-clock-date">{date}</p>
    </div>
  );
}
