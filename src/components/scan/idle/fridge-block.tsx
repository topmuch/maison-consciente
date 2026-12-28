'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 7 — WIDGET FRIGO ALERTES (v42 veille premium)

   Alertes de péremption RÉELLES (FridgeItem — module Frigo
   Intelligent v29, servies par /api/fridge/<houseId>/alerts) :
     🔴 périmé / expire aujourd'hui · 🟠 demain · J+2/3 ·
     🟢 « N produits frais » (stock actif sain)
   ═══════════════════════════════════════════════════════════════ */

export interface IdleFridgeAlert {
  id: string;
  name: string;
  level: 'expired' | 'today' | 'tomorrow' | 'soon' | 'fresh';
  label: string;
}

export interface IdleFridgeData {
  urgent: IdleFridgeAlert[];
  freshCount: number;
  totalActive: number;
}

function dotFor(level: IdleFridgeAlert['level']): string {
  if (level === 'expired' || level === 'today') return '🔴';
  if (level === 'tomorrow' || level === 'soon') return '🟠';
  return '🟢';
}

export function FridgeBlock({ fridge }: { fridge: IdleFridgeData | null }) {
  const hasData = fridge !== null;
  const urgent = fridge?.urgent ?? [];
  const freshCount = fridge?.freshCount ?? 0;

  return (
    <div className="idle-widget idle-fridge idle-anim idle-anim-7">
      <p className="idle-widget-label">🧊 Frigo</p>
      {!hasData ? (
        <p style={{ fontSize: 13, color: 'var(--idle-text-faint)' }}>Stock en cours…</p>
      ) : urgent.length === 0 && freshCount === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--idle-text-faint)' }}>
          Frigo vide — ajoutez des produits depuis SmartShop.
        </p>
      ) : (
        <>
          {urgent.map((a) => (
            <div key={a.id} className="idle-fridge-row">
              <span className="idle-fridge-item">
                {dotFor(a.level)} {a.name}
              </span>
              <span className={`idle-fridge-when level-${a.level}`}>{a.label}</span>
            </div>
          ))}
          {freshCount > 0 && (
            <div className="idle-fridge-row">
              <span className="idle-fridge-item">🟢 {freshCount} produits frais</span>
              <span className="idle-fridge-ok">Tout va bien ✓</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
