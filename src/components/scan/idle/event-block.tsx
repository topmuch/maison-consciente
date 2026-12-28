'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 6 — WIDGET PROCHAIN RDV (v42 veille premium)

   Le plus proche des vrais agendas du foyer (Appointment + 
   CalendarEvent + Reminder — /api/events/<houseId>/next) :
   titre 20 px, date « Demain · 14:00 », lieu, countdown teal.
   ═══════════════════════════════════════════════════════════════ */

export interface IdleNextEvent {
  id: string;
  title: string;
  date: string;
  location: string | null;
  kind: 'rdv' | 'agenda' | 'rappel';
  memberName: string | null;
  countdownMin: number;
}

function countdownLabel(min: number): string {
  if (min <= -60) return 'Passé';
  if (min <= 0) return 'En cours maintenant';
  if (min < 60) return `Dans ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `Dans ${h} h ${m} min` : `Dans ${h} h`;
}

export function EventBlock({ event }: { event: IdleNextEvent | null }) {
  const date = event ? new Date(event.date) : null;
  const isToday = date ? date.toDateString() === new Date().toDateString() : false;
  const isTomorrow = date
    ? date.toDateString() === new Date(Date.now() + 86400000).toDateString()
    : false;
  const dateLabel = date
    ? `${isToday ? "Aujourd'hui" : isTomorrow ? 'Demain' : date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long' })} · ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
    : null;

  return (
    <div className="idle-widget idle-event idle-anim idle-anim-6">
      <p className="idle-widget-label">
        {event?.kind === 'rappel' ? '⏰ Prochain rappel' : '📅 Prochain RDV'}
      </p>
      {event && date ? (
        <>
          <p className="idle-event-title">{event.title}</p>
          <p className="idle-event-date">{dateLabel}</p>
          {event.location && <p className="idle-event-place">📍 {event.location}</p>}
          {event.memberName && <p className="idle-event-place">Pour {event.memberName}</p>}
          <p className="idle-event-countdown">{countdownLabel(event.countdownMin)}</p>
        </>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--idle-text-faint)' }}>
          Aucun événement à venir dans l&apos;agenda familial.
        </p>
      )}
    </div>
  );
}
