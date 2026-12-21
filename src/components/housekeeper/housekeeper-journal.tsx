'use client';

/* ═══════════════════════════════════════════════════════════════
   JOURNAL FEMME DE MÉNAGE — rendu partagé (Module 2 « Infos ménage »)

   Un SEUL rendu pour deux surfaces (harmonisation demandée par le foyer) :
   • QR salon → onglet Messages → sous-onglet « 🏠 Infos ménage »
   • Dashboard → Zones & QR → panneau Femme de ménage → Historique

   Lignes racontées comme une histoire :
   « Awa est arrivée à 09:15 » · « Chambre ✓ » · « Ménage terminé à 12:30 »
   (photos directement consultables) · « Plus de lessive — ajouté à la
   liste » · « Anomalie : verre cassé » (+ photo).
   ═══════════════════════════════════════════════════════════════ */

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  LogIn,
  LogOut,
  PackageX,
  Sparkles,
} from 'lucide-react';

export interface HousekeeperJournalLog {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

/* Libellés des zones de la checklist (payload.zone) */
const ZONE_LABELS: Record<string, string> = {
  entrée_salon: 'Entrée / Salon',
  chambre: 'Chambre',
  salle_de_bain: 'Salle de bain',
  cuisine: 'Cuisine',
};

function zoneLabel(zone: unknown): string {
  const key = typeof zone === 'string' ? zone : '';
  return ZONE_LABELS[key] ?? key.replace(/_/g, ' ') ?? '';
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* Ligne principale racontée (style journal) */
function logLine(log: HousekeeperJournalLog, housekeeperName: string | null): string {
  const p = log.payload || {};
  const who = housekeeperName || 'La femme de ménage';
  switch (log.type) {
    case 'arrival':
      return `${who} est arrivé(e) à ${fmtTime(log.createdAt)}`;
    case 'departure':
      return `Départ à ${fmtTime(log.createdAt)}`;
    case 'task':
      return `${zoneLabel(p.zone) || 'Pièce'} ✓${p.task ? ` · ${String(p.task)}` : ''}`;
    case 'departure_task':
      return `Checklist de départ · ${String(p.task ?? 'vérifiée')} ✓`;
    case 'supply':
      return `${String(p.item ?? 'Produit')} — plus de stock, ajouté à la liste`;
    case 'issue':
      return `Anomalie : ${String(p.note ?? 'signalée')}`;
    case 'done':
      return `Ménage terminé à ${fmtTime(log.createdAt)}`;
    default:
      return `Journal · ${log.type}`;
  }
}

/* Photos du payload (dataURL) — directement consultables */
function LogPhotos({ photos, accent }: { photos: unknown; accent: string }) {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {(photos as string[]).slice(0, 6).map((photo, i) => (
        <a
          key={i}
          href={photo}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative block overflow-hidden rounded-xl border transition-transform hover:scale-[1.04]"
          style={{ borderColor: `${accent}44` }}
          aria-label={`Photo ${i + 1} — consulter en grand`}
          title="Consulter la photo"
        >
          <img
            src={photo}
            alt={`Photo du journal ménage ${i + 1}`}
            loading="lazy"
            className="h-20 w-20 object-cover"
          />
        </a>
      ))}
    </div>
  );
}

/* Couleur par type — arrivée/départ/terminé émeraude, anomalie rose,
   stock orange, tâches cyan (cohérent dashboard & portail) */
const TYPE_COLORS: Record<string, string> = {
  arrival: '#34d399',
  departure: '#fb7185',
  task: '#22d3ee',
  departure_task: '#2dd4bf',
  supply: '#fb923c',
  issue: '#fb7185',
  done: '#34d399',
};

function TypeIcon({ type }: { type: string }) {
  const cls = 'h-4 w-4 shrink-0';
  switch (type) {
    case 'arrival':
      return <LogIn className={cls} />;
    case 'departure':
      return <LogOut className={cls} />;
    case 'task':
    case 'departure_task':
      return <CheckCircle2 className={cls} />;
    case 'supply':
      return <PackageX className={cls} />;
    case 'issue':
      return <AlertTriangle className={cls} />;
    case 'done':
      return <Sparkles className={cls} />;
    default:
      return <ClipboardList className={cls} />;
  }
}

export function HousekeeperJournal({
  logs,
  housekeeperName,
  accent = 'var(--accent-primary)',
  scrollClass = 'max-h-96',
  emptyLabel = 'Rien pour le moment — les pointages et signalements de votre aide ménagère apparaîtront ici.',
}: {
  logs: HousekeeperJournalLog[];
  housekeeperName?: string | null;
  /** Couleur d'accent (portail : accent de la zone ; dashboard : variable thème) */
  accent?: string;
  /** Classe de hauteur max avec défilement (listes longues) */
  scrollClass?: string;
  emptyLabel?: string;
}) {
  if (logs.length === 0) {
    return <p className="text-xs leading-relaxed text-white/50">{emptyLabel}</p>;
  }

  return (
    <div className={`${scrollClass} space-y-2 overflow-y-auto pr-1`}>
      {logs.map((log) => {
        const color = TYPE_COLORS[log.type] ?? accent;
        return (
          <div
            key={log.id}
            className="flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-black/25 px-3.5 py-3"
          >
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
              style={{ background: `${color}1f`, color }}
            >
              <TypeIcon type={log.type} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold leading-snug text-white/90">
                {logLine(log, housekeeperName ?? null)}
              </p>
              <LogPhotos photos={log.payload?.photos} accent={accent} />
              <p className="mt-1.5 text-[10px] font-medium text-white/40">{fmtDateTime(log.createdAt)}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
