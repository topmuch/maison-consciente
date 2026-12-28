'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 5 — WIDGET MENU DU JOUR (v42 veille premium)

   Repas RÉELS du foyer (WeeklyMenu — module maison du dashboard)
   servis par /api/menu/<houseId>/today (fuseau du foyer).
   Le PROCHAIN repas est mis en avant (teal) ; « Servi ✅ » quand
   isReady, sinon l'heure de service. La note du menu sert de
   ligne « chef » (ex. « Cuisiné par Aminata »).
   ═══════════════════════════════════════════════════════════════ */

export interface IdleMenuSlot {
  dishName: string;
  mealTime: string;
  isReady: boolean;
  notes: string | null;
}

export interface IdleMenuToday {
  date: string;
  lunch: IdleMenuSlot | null;
  dinner: IdleMenuSlot | null;
  hasMenu: boolean;
}

function minutesOfDay(hhmm: string): number {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
}

function statusLabel(slot: IdleMenuSlot): string {
  if (slot.isReady) return 'Servi ✅';
  return slot.mealTime || '';
}

export function MenuBlock({ menu }: { menu: IdleMenuToday | null }) {
  if (!menu || (!menu.lunch && !menu.dinner)) {
    return (
      <div className="idle-widget idle-menu idle-anim idle-anim-5">
        <p className="idle-widget-label">🍽️ Menu du jour</p>
        <p style={{ fontSize: 13, color: 'var(--idle-text-faint)' }}>
          Menu non planifié aujourd&apos;hui — à remplir dans le dashboard.
        </p>
      </div>
    );
  }

  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const lunchMin = menu.lunch ? minutesOfDay(menu.lunch.mealTime) : -1;
  const dinnerMin = menu.dinner ? minutesOfDay(menu.dinner.mealTime) : -1;
  // Prochain repas = le 1er dont l'heure de service est passée depuis
  // moins de 3 h (sinon le suivant) — mis en avant en teal.
  const nextIsDinner =
    menu.lunch && menu.dinner
      ? nowMin - lunchMin > 180 && dinnerMin >= 0
        ? true
        : Math.abs(nowMin - dinnerMin) < Math.abs(nowMin - lunchMin) && nowMin >= lunchMin
      : Boolean(menu.dinner) && !menu.lunch;

  const chefNote = menu.dinner?.notes || menu.lunch?.notes || null;

  const row = (slot: IdleMenuSlot | null, label: string, icon: string, highlight: boolean) =>
    slot ? (
      <div key={label} className={`idle-menu-row${highlight ? ' highlight' : ''}`}>
        <span className="idle-menu-slot">
          {icon} {label}
        </span>
        <span className="idle-menu-dish">{slot.dishName}</span>
        <span className="idle-menu-status">{statusLabel(slot)}</span>
      </div>
    ) : null;

  return (
    <div className="idle-widget idle-menu idle-anim idle-anim-5">
      <p className="idle-widget-label">🍽️ Menu du jour</p>
      {row(menu.lunch, 'Déjeuner', '🍚', !nextIsDinner)}
      {row(menu.dinner, 'Dîner', '🍗', nextIsDinner)}
      {chefNote && <p className="idle-menu-chef">{chefNote}</p>}
    </div>
  );
}
