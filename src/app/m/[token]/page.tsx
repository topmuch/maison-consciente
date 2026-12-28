'use client';

/* ═══════════════════════════════════════════════════════════════
   QR PERSONNEL — page d'identification du membre (v36)

   Scannée depuis le QR personnel (onglet Famille du dashboard),
   cette page publique /m/<token> :
   1. affiche le prénom du membre (le token EST l'autorisation) ;
   2. laisse choisir la pièce où il/elle se trouve — GRILLES DE
      CARDS AVEC IMAGES RÉELLES, design harmonisé SmartShop
      (header gradient violet, cards image + overlay, Sora,
      violet #6B46C1 / teal #22E3C0 / corail #FF7A59) ;
   3. enregistre le scan via POST /api/family/scan (source qr_personnel)
      → présence mise à jour partout (portails, hub, dashboard) ;
   4. propose d'ouvrir le portail de la pièce choisie ;
   5. donne accès au module SmartShop via la PWA /shop?token=…
      (l'onglet Frigo N'EST PLUS affiché ici — le frigo vit
      exclusivement dans la PWA SmartShop).

   MODE HORS-LIGNE RENFORCÉ : chaque chargement réussi de
   scan-zones est sauvegardé en IndexedDB (« dernier état connu »).
   Si le réseau tombe, l'interface se rend quand même avec ces
   données + un bandeau ambré, et les scans POST sont empilés
   (clé « pending-scans ») puis rejoués au retour du réseau.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, use, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Sora } from 'next/font/google';
import {
  Bath,
  Bed,
  BedDouble,
  CheckCircle2,
  ChevronRight,
  DoorOpen,
  Home,
  Lamp,
  Loader2,
  MapPin,
  Mic,
  Moon,
  BellRing,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Sofa,
  Sun,
  TreePine,
  Utensils,
  UtensilsCrossed,
  Warehouse,
  WashingMachine,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CompletedListData } from '@/components/scan/portal-widgets';
import { VoiceMessagesInbox } from '@/components/scan/voice-messages-inbox';
import { MemberCallPanel } from '@/components/scan/call-member-panel';
import { AdminPanel } from '@/components/scan/admin-panel';
import { MemberAvatar } from '@/components/scan/family-widgets';
import type { PantryItem, PortalBudget, PurchaseHistoryItem } from '@/components/scan/portal-widgets';
import { appOffline, dateFR, scanZonesKey, startScanQueueListener } from '@/lib/app-offline';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  display: 'swap',
});

/* Design tokens SmartShop (harmonisation v36) */
const PURPLE = '#6B46C1';
const TEAL = '#22E3C0';
const CORAL = '#FF7A59';
const INK = '#1F2937';
const CARD_SHADOW = '0 4px 20px rgba(0,0,0,0.06)';

/* MODE SOMBRE / CLAIR (v37) — clé de mémorisation du choix de l'utilisateur.
   Le sombre reste le design par défaut (fond #07050f), le clair reprend
   la palette SmartShop light : fond crème #F5F5F0, cards blanches, texte
   encre #1F2937. Le header garde son gradient violet dans les deux modes
   (violet nuit en sombre, violet vif en clair — comme l'app SmartShop). */
const QR_THEME_KEY = 'qrpersonnel-theme';

interface SmartShopData {
  zoneSlug: string | null;
  list: { id: string; name: string; items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }> } | null;
  lists?: Array<{ id: string; name: string; items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }> }>;
  completedLists?: CompletedListData[];
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
}

interface ScanZonesResponse {
  success: boolean;
  member?: { name: string; avatarColor: string; avatarUrl?: string; hasPhoto?: boolean; isAdmin?: boolean };
  zones?: Array<{ qrCode: string; name: string }>;
  smartShop?: SmartShopData | null;
  error?: string;
}

type Phase = 'loading' | 'choose' | 'scanning' | 'done' | 'error';

/* ── Images réelles des pièces (v36) : chaque zone du foyer est
      affichée avec une PHOTO (comme les cards SmartShop) au lieu
      d'une simple icône porte. Les images sont locales (~25-120 Ko
      WebP) — chargement rapide même en 3G. ── */
function zoneVisual(name: string): { img: string; icon: LucideIcon } {
  /* sans accents ni casse pour un appariement robuste */
  const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/(enfant|bebe|ado|junior)/.test(n) && /(chambre|room|lit)/.test(n)) return { img: '/zones/kidsroom.webp', icon: BedDouble };
  if (n.includes('chambre')) return { img: '/zones/bedroom.webp', icon: Bed };
  if (n.includes('cuisine')) return { img: '/zones/kitchen.webp', icon: Utensils };
  if (/(a manger|manger|repas|dining)/.test(n)) return { img: '/zones/dining.webp', icon: UtensilsCrossed };
  if (/(salon|sejour|living|tv)/.test(n)) return { img: '/zones/salon.webp', icon: Sofa };
  if (/(bain|douche|wc|toilette|toilett)/.test(n)) return { img: '/zones/bathroom.webp', icon: Bath };
  if (/(entree|couloir|hall|vestibule|porche|accueil)/.test(n)) return { img: '/zones/entree.webp', icon: DoorOpen };
  if (/(bureau|travail|etude|office|coworking)/.test(n)) return { img: '/zones/bureau.webp', icon: Lamp };
  if (/(buanderie|lessive|lingerie|machine)/.test(n)) return { img: '/zones/buanderie.webp', icon: WashingMachine };
  if (/(terrasse|balcon|patio|pergola|veranda|piscine)/.test(n)) return { img: '/zones/terrasse.webp', icon: Sun };
  if (/(garage|parking|abri)/.test(n)) return { img: '/zones/garage.webp', icon: Warehouse };
  if (/(jardin|exterieur|cour|pelouse|potager|barbecue)/.test(n)) return { img: '/zones/jardin.webp', icon: TreePine };
  if (/(dressing|placard|penderie|rangement|cellier|cave|grenier)/.test(n)) return { img: '/zones/default.webp', icon: Shirt };
  return { img: '/zones/default.webp', icon: Home };
}

/* ── Bandeau hors-ligne discret (données du dernier état connu) ── */
function OfflineBanner({ savedAt, onRetry }: { savedAt: number | null; onRetry: () => void }) {
  if (savedAt === null) return null;
  return (
    <div
      role="status"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.08] px-4 py-3 backdrop-blur-xl"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <WifiOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
        <p className="text-xs font-medium text-amber-100/90">
          Mode hors-ligne — données du {dateFR(savedAt)}
        </p>
      </div>
      <button
        onClick={onRetry}
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/20"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        Réessayer
      </button>
    </div>
  );
}

export function MemberScanClient({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [member, setMember] = useState<{
    name: string;
    avatarColor: string;
    avatarUrl?: string;
    hasPhoto?: boolean;
    isAdmin?: boolean;
  } | null>(null);
  const [zones, setZones] = useState<Array<{ qrCode: string; name: string }>>([]);
  const [selectedZone, setSelectedZone] = useState<{ qrCode: string; name: string } | null>(null);
  const [smartShop, setSmartShop] = useState<SmartShopData | null>(null);
  const [error, setError] = useState<string>('');
  const [scannedCount, setScannedCount] = useState(0);
  // Mode hors-ligne : date du dernier état connu (bandeau ambré)
  // + échec de chargement survenu sans réseau (écran d'erreur explicite)
  // + scan POST empilé en file (synchronisation en attente)
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [failedOffline, setFailedOffline] = useState(false);
  const [scanQueued, setScanQueued] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  /* MODE ADMIN — panneau de gestion du système (propriétaire uniquement) */
  const [adminOpen, setAdminOpen] = useState(false);

  /* ══ MODE SOMBRE / CLAIR (v37) ══
     Bouton dans le header (Lune/Soleil) — le choix est mémorisé dans
     localStorage et repris à la prochaine visite. Le sombre reste la
     valeur par défaut : le premier rendu serveur est sombre, puis le
     client applique la préférence mémorisée dès le montage. */
  const [dark, setDark] = useState(true);
  useEffect(() => {
    try {
      /* Lecture post-montage uniquement : le premier rendu serveur est
         sombre, la préférence mémorisée s'applique ensuite — évite tout
         décalage d'hydratation sur l'attribut background. */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem(QR_THEME_KEY) === 'light') setDark(false);
    } catch {
      /* navigation privée — le thème par défaut reste sombre */
    }
  }, []);
  const toggleTheme = useCallback(() => {
    setDark((v) => {
      const next = !v;
      try {
        window.localStorage.setItem(QR_THEME_KEY, next ? 'dark' : 'light');
      } catch {
        /* navigation privée — le thème reste pour la session */
      }
      return next;
    });
  }, []);

  /* Palette dépendante du thème — mêmes tokens que SmartShop (v33) */
  const pageBg = dark ? '#07050f' : '#F5F5F0';
  const cardBg = dark ? 'rgba(255,255,255,0.04)' : '#FFFFFF';
  const cardBorder = dark ? 'rgba(255,255,255,0.08)' : 'rgba(31,41,55,0.10)';
  const headerGradient = dark
    ? 'linear-gradient(135deg, #2E1065 0%, #4C1D95 55%, #6B46C1 100%)'
    : 'linear-gradient(135deg, #6B46C1 0%, #8B5CF6 60%, #A78BFA 100%)';
  const txtMain = dark ? '#FFFFFF' : INK;
  const txtSoft = dark ? 'rgba(255,255,255,0.60)' : 'rgba(31,41,55,0.66)';
  const txtFaint = dark ? 'rgba(255,255,255,0.35)' : 'rgba(31,41,55,0.45)';

  /* Applique un payload scan-zones (frais ou sauvegardé) — true si exploitable */
  const applyScanZones = useCallback((payload: ScanZonesResponse | null | undefined): boolean => {
    if (!payload?.success || !payload.member || !payload.zones?.length) return false;
    setMember(payload.member);
    setZones(payload.zones);
    setSmartShop(payload.smartShop ?? null);
    return true;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/family/scan-zones?token=${encodeURIComponent(token)}`);
        const json = (await res.json().catch(() => ({}))) as ScanZonesResponse;
        if (cancelled) return;
        if (res.ok && applyScanZones(json)) {
          setOfflineSince(null);
          setPhase('choose');
          // Dernier état connu : sauvegarde pour un futur passage hors-ligne
          void appOffline.savePayload<ScanZonesResponse>(scanZonesKey(token), {
            data: json,
            savedAt: Date.now(),
          });
          return;
        }
        if (res.status === 404) {
          // Réponse autoritative du serveur : QR réellement inconnu
          setError(json.error || 'QR personnel non reconnu');
          setFailedOffline(false);
          setPhase('error');
          return;
        }
        // Erreur serveur (500/502…) → tenter le dernier état connu
        const payload = await appOffline.getPayload<ScanZonesResponse>(scanZonesKey(token));
        if (cancelled) return;
        if (applyScanZones(payload?.data)) {
          setOfflineSince(payload?.savedAt ?? null);
          setScanQueued(false);
          setPhase('choose');
          return;
        }
        setError(json.error || 'Connexion impossible — réessayez');
        setFailedOffline(false);
        setPhase('error');
      } catch {
        // Réseau indisponible → dernier état connu IndexedDB
        if (cancelled) return;
        const payload = await appOffline.getPayload<ScanZonesResponse>(scanZonesKey(token));
        if (cancelled) return;
        if (applyScanZones(payload?.data)) {
          setOfflineSince(payload?.savedAt ?? null);
          setScanQueued(false);
          setPhase('choose');
          return;
        }
        const offline = !appOffline.isOnline();
        setFailedOffline(offline);
        setError(
          offline
            ? 'Vous êtes hors ligne et aucune donnée sauvegardée n\u2019est disponible pour ce QR. Reconnectez-vous une première fois avec du réseau.'
            : 'Connexion impossible — réessayez'
        );
        setPhase('error');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [token, refreshKey, applyScanZones]);

  /* Relance complète du chargement (bouton « Réessayer » du bandeau) */
  const retryLoad = useCallback(() => {
    setPhase('loading');
    setRefreshKey((k) => k + 1);
  }, []);

  const identify = useCallback(
    async (zone: { qrCode: string; name: string }) => {
      setSelectedZone(zone);
      setPhase('scanning');
      const body = { zoneSlug: zone.qrCode, scanQrToken: token, source: 'qr_personnel' };
      try {
        const res = await fetch('/api/family/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const json = (await res.json()) as { success?: boolean; error?: string };
        if (!res.ok || !json.success) {
          setError(json.error || 'Identification impossible');
          setPhase('error');
          return;
        }
        setScanQueued(false);
        setScannedCount((c) => c + 1);
        setPhase('done');
      } catch {
        // Hors-ligne : le scan est empilé en IndexedDB (clé « pending-scans »)
        // puis rejoué automatiquement au retour du réseau.
        await appOffline.queuePendingScan(body);
        setScanQueued(true);
        setScannedCount((c) => c + 1);
        setPhase('done');
      }
    },
    [token]
  );

  /* ── Recharge silencieuse après une modification (SmartShop, mais aussi
        mode admin : noms de zones/membres, frigo…) sans toucher aux autres
        états ni réinitialiser la phase en cours ── */
  const refreshSmartShop = useCallback(async () => {
    try {
      const res = await fetch(`/api/family/scan-zones?token=${encodeURIComponent(token)}`);
      const json = (await res.json()) as ScanZonesResponse;
      if (json?.success) {
        if (json.member) setMember(json.member);
        if (json.zones?.length) setZones(json.zones);
        setSmartShop(json.smartShop ?? null);
        // Le réseau est revenu : le payload frais remplace le dernier état connu
        setOfflineSince(null);
        void appOffline.savePayload<ScanZonesResponse>(scanZonesKey(token), {
          data: json,
          savedAt: Date.now(),
        });
      }
    } catch {
      /* silencieux — l'affichage reste sur les dernières données */
    }
  }, [token]);

  /* ── File des scans hors-ligne : rejouée à l'ouverture (si en ligne)
        et automatiquement au retour du réseau (événement « online ») ── */
  useEffect(() => {
    if (appOffline.isOnline()) {
      void appOffline.flushPendingScans();
    }
    const stop = startScanQueueListener((synced) => {
      if (synced > 0) {
        setScanQueued(false);
        void refreshSmartShop();
      }
    });
    return stop;
  }, [refreshSmartShop]);

  /* ── Chargement ── */
  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center" style={{ background: pageBg }}>
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: TEAL }} aria-label="Chargement" />
      </div>
    );
  }

  /* ── Erreur (état hors-ligne explicite quand le réseau est coupé) ── */
  if (phase === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6" style={{ background: pageBg }}>
        <div
          className="w-full max-w-sm rounded-3xl border p-6 text-center backdrop-blur-xl"
          style={{ background: cardBg, borderColor: cardBorder, boxShadow: dark ? '0 10px 34px rgba(0,0,0,0.35)' : CARD_SHADOW }}
        >
          {failedOffline ? (
            <WifiOff className="mx-auto mb-3 h-10 w-10 text-amber-500" aria-hidden />
          ) : (
            <XCircle className="mx-auto mb-3 h-10 w-10" style={{ color: CORAL }} aria-hidden />
          )}
          <h1 className="mb-2 text-lg font-bold" style={{ color: txtMain }}>
            {failedOffline ? 'Vous êtes hors ligne' : 'QR non reconnu'}
          </h1>
          <p className="mb-5 text-sm leading-relaxed" style={{ color: txtSoft }}>{error}</p>
          {failedOffline && (
            <p className="mb-5 text-xs leading-relaxed" style={{ color: txtFaint }}>
              Certaines fonctionnalités restent accessibles depuis vos QR déjà visités.
            </p>
          )}
          <button
            onClick={() => {
              setPhase('loading');
              window.location.reload();
            }}
            className="h-11 w-full rounded-xl text-sm font-semibold transition-colors hover:opacity-90"
            style={{ background: 'rgba(34,227,192,0.15)', color: TEAL }}
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  /* ── Identification réussie ── */
  if (phase === 'done' && member && selectedZone) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-6" style={{ background: pageBg }}>
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm overflow-hidden rounded-[28px] border backdrop-blur-xl"
          style={{
            background: cardBg,
            borderColor: cardBorder,
            boxShadow: dark ? '0 10px 34px rgba(0,0,0,0.35)' : CARD_SHADOW,
          }}
        >
          {/* En-tête gradient violet — même langage que SmartShop */}
          <div
            className="px-5 pb-5 pt-6 text-center"
            style={{ background: headerGradient }}
          >
            <div
              className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/20 backdrop-blur"
              aria-hidden="true"
            >
              <CheckCircle2 className="h-8 w-8 text-white" />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/70">Identification réussie</p>
            <h1 className="mt-1 text-[22px] font-extrabold leading-tight text-white">Bienvenue {member.name} !</h1>
            {member && (
              <div className="mt-3 flex w-fit items-center gap-2 rounded-full bg-white/[0.14] py-1 pl-1 pr-3 backdrop-blur mx-auto">
                <MemberAvatar
                  name={member.name}
                  avatarColor={member.avatarColor}
                  avatarUrl={member.hasPhoto ? member.avatarUrl : null}
                  className="h-8 w-8 text-sm"
                />
                <span className="max-w-[160px] truncate text-sm font-bold text-white">
                  {selectedZone.name}
                  {scannedCount > 1 ? ` · ${scannedCount} scans` : ''}
                </span>
              </div>
            )}
          </div>
          <div className="p-5">
            {offlineSince !== null && <OfflineBanner savedAt={offlineSince} onRetry={retryLoad} />}
            {scanQueued && (
              <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] px-3 py-2.5">
                <p className="text-[11px] leading-relaxed text-amber-100/90">
                  Ton identification est enregistrée sur cet appareil — elle sera
                  synchronisée automatiquement dès le retour du réseau.
                </p>
              </div>
            )}
            <Link
              href={`/scan/${selectedZone.qrCode}`}
              className="mb-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors hover:opacity-90"
              style={{ background: 'rgba(34,227,192,0.15)', color: TEAL }}
            >
              <DoorOpen className="h-4 w-4" />
              Ouvrir le portail {selectedZone.name}
            </Link>
            {/* SMARTSHOP — PWA /shop : le token du membre EST l'autorisation → /shop?token=… */}
            <Link
              href={`/shop?token=${encodeURIComponent(token)}`}
              className="mb-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-extrabold text-white transition-transform active:scale-[0.98]"
              style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)`, boxShadow: '0 8px 20px rgba(107,70,193,0.4)' }}
            >
              <ShoppingCart className="h-4 w-4" />
              Ouvrir SmartShop
            </Link>
            <button
              onClick={() => setPhase('choose')}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors hover:bg-black/[0.04]"
              style={{ borderColor: cardBorder, color: txtSoft }}
            >
              <MapPin className="h-4 w-4" />
              Changer de pièce
            </button>
            {/* MODE ADMIN — gestion du système par téléphone (propriétaire uniquement) */}
            {member?.isAdmin && (
              <button
                onClick={() => setAdminOpen(true)}
                className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl border text-sm font-bold transition-colors hover:bg-[#d4a853]/20"
                style={{ borderColor: 'rgba(212,168,83,0.45)', background: 'rgba(212,168,83,0.12)', color: '#B8862F' }}
              >
                <ShieldCheck className="h-4 w-4" />
                Mode Admin — Gérer la maison
              </button>
            )}
            {/* MODE ADMIN — panneau plein écran de gestion du système */}
            {adminOpen && member?.isAdmin && (
              <AdminPanel
                token={token}
                onClose={() => setAdminOpen(false)}
                onDataChanged={() => void refreshSmartShop()}
              />
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  /* ── Choix de la pièce — grilles de cards IMAGES RÉELLES (design SmartShop) ── */
  return (
    <div className="min-h-screen pb-10" style={{ background: pageBg }}>
      {/* Header gradient violet — harmonisé SmartShop (v36) + toggle thème (v37) */}
      <header
        className="rounded-b-[28px] px-4 pb-6 pt-7"
        style={{ background: headerGradient }}
      >
        <div className="flex items-start justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/70">
              Bonjour {member?.name ?? ''}
            </p>
            <h1 className="mt-1 text-[28px] font-extrabold leading-none tracking-tight text-white">
              Où es-tu ?
            </h1>
            <p className="mt-1.5 text-[11px] font-semibold text-white/75">
              Touche ta pièce — ta présence est enregistrée instantanément
            </p>
          </div>
          {/* BOUTON MODE SOMBRE / CLAIR (v37) + QR — cercles de droite du header */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              onClick={toggleTheme}
              className="flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-95"
              style={{
                background: dark ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.24)',
                boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
                backdropFilter: 'blur(6px)',
              }}
              aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
              title={dark ? 'Mode clair' : 'Mode sombre'}
            >
              {dark ? (
                <Moon className="h-5 w-5" style={{ color: PURPLE }} aria-hidden />
              ) : (
                <Sun className="h-5 w-5 text-white" aria-hidden />
              )}
            </button>
            <div
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white"
              style={{ boxShadow: '0 4px 16px rgba(0,0,0,0.18)' }}
              aria-hidden="true"
            >
              <QrCode className="h-5 w-5" style={{ color: INK }} />
            </div>
          </div>
        </div>
        {member && (
          <div className="mt-4 flex w-fit items-center gap-2 rounded-full bg-white/[0.14] py-1 pl-1 pr-3 backdrop-blur">
            <MemberAvatar
              name={member.name}
              avatarColor={member.avatarColor}
              avatarUrl={member.hasPhoto ? member.avatarUrl : null}
              className="h-9 w-9 text-sm"
            />
            <span className="max-w-[180px] truncate text-sm font-bold text-white">{member.name}</span>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">QR Personnel</span>
          </div>
        )}
      </header>

      <div className="px-4 pt-5">
        <OfflineBanner savedAt={offlineSince} onRetry={retryLoad} />

        {/* Grille 2 colonnes — cards photo + overlay + nom (même style que
            les cards SmartShop : image de fond, cercle icône blanc, texte
            blanc extrabold en bas) */}
        <div className="grid grid-cols-2 gap-3">
          {zones.map((zone, i) => {
            const v = zoneVisual(zone.name);
            const isSelecting = phase === 'scanning' && selectedZone?.qrCode === zone.qrCode;
            return (
              <button
                key={zone.qrCode}
                onClick={() => void identify(zone)}
                disabled={phase === 'scanning'}
                className="relative h-[150px] overflow-hidden rounded-[20px] text-left transition-transform active:scale-[0.98] disabled:opacity-60"
                style={{ boxShadow: '0 6px 22px rgba(0,0,0,0.3)' }}
                aria-label={`Je suis dans : ${zone.name}`}
              >
                <img
                  src={v.img}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  loading={i < 4 ? 'eager' : 'lazy'}
                />
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(to top, rgba(7,5,15,0.78) 0%, rgba(7,5,15,0.30) 52%, rgba(7,5,15,0.12) 100%)' }}
                />
                {/* Icône dans cercle blanc 40 px — même gabarit que SmartShop */}
                <div className="absolute left-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow" aria-hidden="true">
                  <v.icon className="h-5 w-5" style={{ color: PURPLE }} />
                </div>
                <div className="absolute bottom-3 left-3 right-3">
                  <p className="text-[17px] font-extrabold leading-tight text-white">{zone.name}</p>
                </div>
                {isSelecting && (
                  <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(34,227,192,0.28)' }}>
                    <Loader2 className="h-7 w-7 animate-spin text-white" />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* MODE ADMIN — gestion du système par téléphone (propriétaire uniquement) */}
        {member?.isAdmin && (
          <button
            onClick={() => setAdminOpen(true)}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border text-sm font-bold transition-colors hover:bg-[#d4a853]/20"
            style={{ borderColor: 'rgba(212,168,83,0.45)', background: 'rgba(212,168,83,0.12)', color: dark ? '#d4a853' : '#B8862F' }}
          >
            <ShieldCheck className="h-4.5 w-4.5" />
            Mode Admin — Gérer la maison
          </button>
        )}

        {/* SMARTSHOP — carte lien vers la PWA /shop (le token du membre EST
            l'autorisation). Card gradient violet, même style que l'app. */}
        <Link
          href={`/shop?token=${encodeURIComponent(token)}`}
          className="mt-5 flex items-center gap-3 rounded-[20px] p-4 text-left transition-transform active:scale-[0.99]"
          style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)`, boxShadow: '0 8px 24px rgba(107,70,193,0.4)' }}
        >
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur"
            aria-hidden="true"
          >
            <ShoppingCart className="h-5 w-5 text-white" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-white">
              SmartShop
              {smartShop?.list ? (
                <span className="ml-1.5 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                  {smartShop.list.items.filter((i) => !i.isChecked).length} à acheter
                </span>
              ) : null}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-white/80">
              Liste guidée, scanner de produits, promos, itinéraire et historique
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-white/70" />
        </Link>

        {/* SONNETTE INTERNE (v39) — appels reçus + Ne pas déranger */}
        <div className="mt-5 text-left">
          <div className="mb-2 flex items-center gap-2">
            <BellRing className="h-4 w-4" style={{ color: PURPLE }} />
            <h3 className="text-sm font-bold" style={{ color: txtMain }}>Sonnette interne</h3>
          </div>
          <MemberCallPanel memberToken={token} dark={dark} />
        </div>

        {/* MESSAGES VOCAUX personnalisés — « Mes messages » + famille (v25.0) */}
        <div className="mt-5 text-left">
          <div className="mb-2 flex items-center gap-2">
            <Mic className="h-4 w-4" style={{ color: TEAL }} />
            <h3 className="text-sm font-bold" style={{ color: txtMain }}>Messages vocaux</h3>
          </div>
          <VoiceMessagesInbox token={token} accent="#22d3ee" theme={dark ? 'dark' : 'light'} />
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed" style={{ color: txtFaint }}>
          Ta présence est enregistrée instantanément — la famille sait où tu es.
        </p>

        {/* MODE ADMIN — panneau plein écran de gestion du système */}
        {adminOpen && member?.isAdmin && (
          <AdminPanel
            token={token}
            onClose={() => setAdminOpen(false)}
            onDataChanged={() => void refreshSmartShop()}
          />
        )}
      </div>
    </div>
  );
}

export default function MemberScanPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);

  return (
    <main className={`${sora.className} min-h-screen antialiased`}>
      <MemberScanClient token={token} />
    </main>
  );
}
