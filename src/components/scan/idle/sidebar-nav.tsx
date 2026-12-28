'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 1 — SIDEBAR NAVIGATION (v42 veille premium)

   Pilier vertical flottant à gauche : les PIÈCES RÉELLES du
   foyer (zones de la BDD) en icônes circulaires néon. La pièce
   actuelle (QR scanné par la tablette) porte le glow violet.
   Un tap navigue vers le portail de la pièce. Label « Maellis »
   en bas de la colonne.
   ═══════════════════════════════════════════════════════════════ */

import {
  Bath,
  Bed,
  CookingPot,
  DoorOpen,
  Flower2,
  Home,
  Lamp,
  Sofa,
  UtensilsCrossed,
  Warehouse,
} from 'lucide-react';

export interface IdleZone {
  id: string;
  name: string;
  qrCode: string;
  color: string | null;
}

/** Appariement nom de zone → icône (sans accents, même règle que
 *  les visuels de pièces du QR personnel v36). */
function zoneIcon(name: string): React.ElementType {
  const n = name.toLowerCase();
  if (n.includes('chambre') || n.includes('bedroom')) return Bed;
  if (n.includes('salon') || n.includes('séjour') || n.includes('sejour')) return Sofa;
  if (n.includes('cuisine') || n.includes('kitchen')) return CookingPot;
  if (n.includes('salle à manger') || n.includes('salle a manger') || n.includes('dining')) return UtensilsCrossed;
  if (n.includes('bain') || n.includes('douche') || n.includes('wc') || n.includes('toilette')) return Bath;
  if (n.includes('entr') || n.includes('hall') || n.includes('couloir')) return DoorOpen;
  if (n.includes('bureau') || n.includes('office')) return Lamp;
  if (n.includes('jardin') || n.includes('terrasse') || n.includes('ext')) return Flower2;
  if (n.includes('garage') || n.includes('parking') || n.includes('buanderie')) return Warehouse;
  return Home;
}

export function SidebarNav({
  zones,
  activeZoneSlug,
}: {
  zones: IdleZone[];
  activeZoneSlug: string;
}) {
  const shown = zones.slice(0, 8);
  return (
    <nav className="idle-sidebar idle-anim idle-anim-1" aria-label="Pièces de la maison">
      {shown.map((z) => {
        const Icon = zoneIcon(z.name);
        const active = z.qrCode === activeZoneSlug;
        return (
          <button
            key={z.id}
            type="button"
            className={`idle-nav-item${active ? ' active' : ''}`}
            onClick={() => {
              window.location.href = `/scan/${z.qrCode}`;
            }}
            aria-label={`Aller dans ${z.name}`}
            title={z.name}
          >
            <span className="idle-nav-icon">
              <Icon style={{ width: 24, height: 24 }} strokeWidth={1.8} />
            </span>
            <span className="idle-nav-label">{z.name}</span>
          </button>
        );
      })}
      {shown.length > 0 && <div className="idle-sidebar-sep" />}
      <span className="idle-nav-brand">Maellis</span>
    </nav>
  );
}
