'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 4 — WIDGET PRÉSENCES FAMILLE (v42 veille premium)

   « À la maison » : membres RÉELS du foyer (détection de
   présence par scans QR + GPS — /api/family/status) avec
   photo/avatar, pièce actuelle et heure d'arrivée.
     🟢 présent (scan < 2 h) · 🟡 vu récemment (2–4 h) ·
     🟠 en route (GPS) · ⚫ hors maison
   ═══════════════════════════════════════════════════════════════ */

export interface IdlePresenceMember {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  avatarUrl: string | null;
  state: string;
  statusText: string;
  lastZoneName: string | null;
  lastScanAt: string | null;
}

function dotColor(state: string): string {
  if (state === 'present') return '#4ade80';
  if (state === 'en_route') return '#fb923c';
  if (state === 'recent') return '#facc15';
  return '#6b7280';
}

function sinceLabel(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `depuis ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function PresenceBlock({ members }: { members: IdlePresenceMember[] }) {
  const shown = members.slice(0, 6);
  return (
    <div className="idle-widget idle-presence idle-anim idle-anim-4">
      <p className="idle-widget-label">👨‍👩‍👧 À la maison</p>
      {shown.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--idle-text-faint)' }}>
          Aucun membre enregistré pour le moment.
        </p>
      ) : (
        <div>
          {shown.map((m) => {
            const since = m.state === 'present' ? sinceLabel(m.lastScanAt) : null;
            const sub = since ? `${m.statusText} (${since})` : m.statusText;
            return (
              <div key={m.id} className="idle-presence-row">
                <span
                  className="idle-presence-avatar"
                  style={
                    m.avatarUrl
                      ? { backgroundImage: `url(${m.avatarUrl})` }
                      : { background: m.avatarColor || '#d4a853' }
                  }
                >
                  {!m.avatarUrl && m.name.charAt(0).toUpperCase()}
                  <span
                    className="idle-presence-dot"
                    style={{ background: dotColor(m.state) }}
                    aria-hidden
                  />
                </span>
                <div style={{ minWidth: 0 }}>
                  <p className="idle-presence-name">{m.name}</p>
                  <p className="idle-presence-sub">{sub}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
