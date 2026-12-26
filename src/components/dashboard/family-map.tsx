'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { MapPinned, Loader2, WifiOff } from 'lucide-react';
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Circle,
  Tooltip,
  Popup,
  useMap,
  Marker,
} from 'react-leaflet';
import L from 'leaflet';
import { Badge } from '@/components/ui/badge';

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Family Interactive Map

   Vraie carte OpenStreetMap (tuiles gratuites, sans clé API) :
   - CartoDB Dark Matter la nuit (données OSM, style sombre)
   - Tuiles OSM standards le jour
   - Membres positionnés à leurs vraies coordonnées GPS
     (FamilyMember.lastKnownLat/Lng)
   - Zones géographiques (GeoFence) dessinées en cercles
   - Adapté au thème néon / template dark (fond noir)
   ═══════════════════════════════════════════════════════ */

/* ── Types (alignés sur l'API /api/family-members) ── */

export interface MapMember {
  id: string;
  name: string;
  status: string;
  avatarColor: string;
  lastKnownLat: number | null;
  lastKnownLng: number | null;
  lastKnownAt: string | null;
  lastKnownAccuracy: number | null;
  batteryLevel: number | null;
  consentGiven: boolean;
}

interface GeoFenceShape {
  id: string;
  name: string;
  type: string;
  centerLat: number;
  centerLng: number;
  radiusMeters: number;
  color: string;
  isActive: boolean;
}

/* ── Libellés de statut (identiques au dashboard famille) ── */

const STATUS_LABEL: Record<string, string> = {
  home: 'Maison',
  away: 'Absent',
  school: 'École',
  work: 'Travail',
  en_route: 'En route',
  offline: 'Hors ligne',
};

const STATUS_COLOR: Record<string, string> = {
  home: '#3ee6a0',
  en_route: '#00e5d0',
  school: '#38bdf8',
  work: '#818cf8',
  away: '#94a3b8',
  offline: '#6b7280',
};

/* Position considérée trop ancienne pour être fiable (6 h) */
const STALE_MS = 6 * 60 * 60 * 1000;

function relativeTime(dateStr: string | null): string {
  if (!dateStr) return 'jamais';
  const diff = Date.now() - new Date(dateStr).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

/* ── Tuiles : sombres (CartoDB/OSM) le jour standard — gratuites, sans clé ── */

function useIsDarkMap() {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const el = document.documentElement;
    const sync = () => setIsDark(el.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  return isDark;
}

/* ── Tuiles OpenStreetMap standards — gratuites, SANS clé API ──
   (CartoDB Dark Matter exige désormais une clé API ; le mode sombre
   est obtenu par un filtre CSS sur les tuiles, voir globals.css) */

const TILES_OSM = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
};

/* ── Ajuste la vue sur tous les points au chargement ── */

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
    } else {
      map.fitBounds(points as L.LatLngBoundsLiteral, { padding: [40, 40], maxZoom: 15 });
    }
  }, [map, points]);
  return null;
}

/* ── v37 : auto-correction de la taille du conteneur ──
   Leaflet calcule la taille du conteneur UNE FOIS à l'initialisation.
   Si la carte monte pendant une animation (motion opacity/translate),
   dans un onglet qui vient d'être affiché, ou pendant que le bundle
   dynamic import se charge, le conteneur peut encore changer de
   dimensions ensuite → tuiles grises / carte décalée / moitié de
   carte vide (« la carte ne s'affiche pas bien »).
   Fix : invalidateSize au montage + ResizeObserver sur le conteneur. */
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    /* rAF double : après le paint de montage et après le suivant */
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      map.invalidateSize();
      raf2 = requestAnimationFrame(() => map.invalidateSize());
    });
    const container = map.getContainer();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(container);
    /* petites répétitions de sécurité pendant 1 s (animations framer-motion) */
    const kicks = [80, 200, 400, 700, 1000].map((ms) => setTimeout(() => map.invalidateSize(), ms));
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      ro?.disconnect();
      kicks.forEach(clearTimeout);
    };
  }, [map]);
  return null;
}

/* ── Marqueur « maison » (icône SVG maison, pas d'asset externe) ── */

function houseIcon(color: string) {
  return L.divIcon({
    className: 'family-map-home-icon',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:${color}26;border:2px solid ${color};box-shadow:0 0 12px ${color}66">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>
    </div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

/* ── Composant principal ── */

export default function FamilyMap({ members }: { members: MapMember[] }) {
  const isDark = useIsDarkMap();
  const [fences, setFences] = useState<GeoFenceShape[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/geofences')
      .then((r) => r.json())
      .then((d) => {
        if (alive && d?.success) setFences(d.fences as GeoFenceShape[]);
        else if (alive) setFences([]);
      })
      .catch(() => alive && setFences([]));
    return () => {
      alive = false;
    };
  }, []);

  /* Membres ayant une position exploitable */
  const located = useMemo(
    () =>
      members.filter(
        (m) =>
          typeof m.lastKnownLat === 'number' &&
          typeof m.lastKnownLng === 'number' &&
          Number.isFinite(m.lastKnownLat) &&
          Number.isFinite(m.lastKnownLng),
      ),
    [members],
  );

  const activeFences = useMemo(
    () => (fences ?? []).filter((f) => f.isActive),
    [fences],
  );

  const homeFence = useMemo(
    () => activeFences.find((f) => f.type === 'home') ?? null,
    [activeFences],
  );

  const allPoints = useMemo<[number, number][]>(
    () => [
      ...located.map((m) => [m.lastKnownLat as number, m.lastKnownLng as number] as [number, number]),
      ...activeFences.map((f) => [f.centerLat, f.centerLng] as [number, number]),
    ],
    [located, activeFences],
  );

  const center: [number, number] = homeFence
    ? [homeFence.centerLat, homeFence.centerLng]
    : allPoints[0] ?? [46.6, 2.4]; // défaut : centre France
  const defaultZoom = allPoints.length === 0 ? 5 : 13;

  const tiles = TILES_OSM;

  const onlineCount = members.filter((m) => m.status !== 'offline').length;

  return (
    <CardShell onlineCount={onlineCount} total={members.length}>
      <div className="relative w-full h-[320px] sm:h-[420px] z-0">
        <MapContainer
          center={center}
          zoom={defaultZoom}
          scrollWheelZoom
          className="h-full w-full"
          style={{ background: isDark ? '#0b0b10' : '#e8e6f0' }}
        >
          <TileLayer url={tiles.url} attribution={tiles.attribution} />

          {/* Zones géographiques (cercles GeoFence) */}
          {activeFences.map((f) => (
            <Circle
              key={f.id}
              center={[f.centerLat, f.centerLng]}
              radius={f.radiusMeters || 200}
              pathOptions={{
                color: f.color,
                weight: 1.5,
                dashArray: '5 6',
                fillColor: f.color,
                fillOpacity: 0.07,
              }}
            >
              <Tooltip direction="top" opacity={1}>
                <span className="text-xs font-semibold">{f.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {' '}— {f.type === 'home' ? 'Maison' : f.type === 'school' ? 'École' : f.type === 'work' ? 'Travail' : 'Zone'} ({Math.round(f.radiusMeters)} m)
                </span>
              </Tooltip>
            </Circle>
          ))}

          {/* Marqueur maison */}
          {homeFence && (
            <Marker position={[homeFence.centerLat, homeFence.centerLng]} icon={houseIcon(homeFence.color || '#3ee6a0')}>
              <Tooltip direction="top" offset={[0, -14]} opacity={1}>
                <span className="text-xs font-semibold">{homeFence.name || 'Maison'}</span>
              </Tooltip>
            </Marker>
          )}

          {/* Membres — vraies positions GPS */}
          {located.map((m) => {
            const stale =
              !m.lastKnownAt || Date.now() - new Date(m.lastKnownAt).getTime() > STALE_MS;
            const baseColor = stale ? '#6b7280' : m.avatarColor || STATUS_COLOR[m.status] || '#00e5d0';
            const lat = m.lastKnownLat as number;
            const lng = m.lastKnownLng as number;
            return (
              <CircleMarker
                key={m.id}
                center={[lat, lng]}
                radius={stale ? 7 : 10}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2.5,
                  fillColor: baseColor,
                  fillOpacity: 0.95,
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -10]} className="family-map-tooltip">
                  {m.name}
                </Tooltip>
                <Popup>
                  <div style={{ minWidth: 170 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>{m.name}</div>
                    <div style={{ fontSize: 12 }}>
                      Statut : <strong>{STATUS_LABEL[m.status] || m.status}</strong>
                    </div>
                    <div style={{ fontSize: 12 }}>
                      Vu {relativeTime(m.lastKnownAt)}
                      {stale ? ' (position ancienne)' : ''}
                    </div>
                    {m.lastKnownAccuracy != null && (
                      <div style={{ fontSize: 12 }}>Précision GPS : ±{Math.round(m.lastKnownAccuracy)} m</div>
                    )}
                    {m.batteryLevel != null && (
                      <div style={{ fontSize: 12 }}>Batterie : {m.batteryLevel}%</div>
                    )}
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}

          <FitBounds points={allPoints} />
          <AutoResize />
        </MapContainer>

        {/* État vide : aucune position partagée */}
        {allPoints.length === 0 && (
          <div className="absolute inset-0 z-[500] flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm text-center p-6">
            <WifiOff className="w-8 h-8 text-muted-foreground/60" />
            <p className="text-sm font-semibold text-foreground/85">Aucune position à afficher</p>
            <p className="text-xs text-muted-foreground max-w-[320px]">
              Les membres apparaîtront sur la carte dès qu&apos;ils auront donné leur consentement et
              partagé leur position (suivi activé + application mobile / lien de tracking).
            </p>
          </div>
        )}

        {/* Légende des statuts */}
        {located.length > 0 && (
          <div className="absolute bottom-3 left-3 z-[500] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-background/80 backdrop-blur-md px-3 py-2">
            {(['home', 'en_route', 'school', 'work', 'away'] as const).map((s) => (
              <span key={s} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full border border-white/70"
                  style={{ background: STATUS_COLOR[s] }}
                />
                {STATUS_LABEL[s]}
              </span>
            ))}
          </div>
        )}
      </div>
    </CardShell>
  );
}

/* ── Coque visuelle identique aux autres cartes du dashboard ── */

function CardShell({
  children,
  onlineCount,
  total,
}: {
  children: React.ReactNode;
  onlineCount: number;
  total: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }}
    >
      <div className="backdrop-blur-xl bg-card/60 border border-border rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-6 pb-4">
          <div className="flex items-center gap-2 mb-4">
            <MapPinned className="w-4 h-4 text-[#00e5d0]" />
            <h2 className="text-sm font-semibold text-foreground/90">Carte de la famille</h2>
            <Badge
              variant="outline"
              className="ml-auto text-[10px] px-2 py-0.5 border-border text-muted-foreground bg-muted/50"
            >
              {onlineCount}/{total} en ligne
            </Badge>
          </div>
        </div>
        {children}
      </div>
    </motion.div>
  );
}

/* Préchargement affiché pendant le chargement du bundle map (dynamic import) */
export function FamilyMapSkeleton() {
  return (
    <div className="backdrop-blur-xl bg-card/60 border border-border rounded-2xl p-6">
      <div className="flex items-center gap-2 mb-4">
        <MapPinned className="w-4 h-4 text-[#00e5d0]" />
        <h2 className="text-sm font-semibold text-foreground/90">Carte de la famille</h2>
      </div>
      <div className="flex flex-col items-center justify-center h-[320px] sm:h-[420px] rounded-xl bg-muted/30 gap-3">
        <Loader2 className="w-6 h-6 text-[#00e5d0] animate-spin" />
        <span className="text-[11px] text-muted-foreground/70">Chargement de la carte interactive…</span>
      </div>
    </div>
  );
}
