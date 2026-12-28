'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 8 — ORBE VOCAL AMINA (v42 veille premium)

   Sphère animée (pulse 3 s + anneau en rotation 10 s) avec glow
   violet/rose, label « Dites « Hey <assistant> » » (nom RÉEL de
   l'assistant du foyer — /api/assistant-name) et ondes sonores
   ondulantes. Un tap sur l'orbe (comme partout ailleurs) dissout
   la veille — le portail contient l'orbe vocale interactive.
   ═══════════════════════════════════════════════════════════════ */

export function VoiceOrb({
  assistantName,
  onWake,
}: {
  assistantName: string;
  onWake: () => void;
}) {
  return (
    <div className="idle-orb-wrap idle-anim idle-anim-7">
      <button
        type="button"
        className="idle-orb"
        onClick={onWake}
        aria-label={`Réveiller l'écran — assistant ${assistantName}`}
        style={{ position: 'relative' }}
      >
        <span className="idle-orb-spin" aria-hidden />
      </button>
      <p className="idle-orb-label">Dites « Hey {assistantName} »</p>
      <div className="idle-orb-waves" aria-hidden>
        <span className="idle-orb-wave" />
        <span className="idle-orb-wave" />
        <span className="idle-orb-wave" />
        <span className="idle-orb-wave" />
        <span className="idle-orb-wave" />
      </div>
    </div>
  );
}
