'use client';

/* ═══════════════════════════════════════════════════════════════
   QR PERSONNEL — page d'identification du membre

   Scannée depuis le QR personnel (onglet Famille du dashboard),
   cette page publique /m/<token> :
   1. affiche le prénom du membre (le token EST l'autorisation) ;
   2. laisse choisir la pièce où il/elle se trouve ;
   3. enregistre le scan via POST /api/family/scan (source qr_personnel)
      → présence mise à jour partout (portails, hub, dashboard) ;
   4. propose d'ouvrir le portail de la pièce choisie ;
   5. donne accès au module SmartShop (liste de courses + stock
      maison) — même carte publique que sur les portails QR.

   MODE HORS-LIGNE RENFORCÉ : chaque chargement réussi de
   scan-zones est sauvegardé en IndexedDB (« dernier état connu »).
   Si le réseau tombe, l'interface se rend quand même avec ces
   données + un bandeau ambré, et les scans POST sont empilés
   (clé « pending-scans ») puis rejoués au retour du réseau.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, use, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { CheckCircle2, ChevronRight, DoorOpen, Loader2, MapPin, Mic, QrCode, RefreshCw, ShieldCheck, ShoppingCart, WifiOff, XCircle } from 'lucide-react';
import type { CompletedListData } from '@/components/scan/portal-widgets';
import { VoiceMessagesInbox } from '@/components/scan/voice-messages-inbox';
import { FrigoMiniCard } from '@/components/frigo/frigo-mini-card';
import { AdminPanel } from '@/components/scan/admin-panel';
import { MemberAvatar } from '@/components/scan/family-widgets';
import type { PantryItem, PortalBudget, PurchaseHistoryItem } from '@/components/scan/portal-widgets';
import { appOffline, dateFR, scanZonesKey, startScanQueueListener } from '@/lib/app-offline';

interface SmartShopData {
  zoneSlug: string | null;
  list: { id: string; name: string; items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }> } | null;
  lists?: Array<{ id: string; name: string; items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }> }>;
  completedLists?: CompletedListData[];
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
}

interface FrigoMiniItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  location: string;
  expirationDate: string;
  daysLeft: number;
}

interface ScanZonesResponse {
  success: boolean;
  member?: { name: string; avatarColor: string; avatarUrl?: string; hasPhoto?: boolean; isAdmin?: boolean };
  zones?: Array<{ qrCode: string; name: string }>;
  smartShop?: SmartShopData | null;
  frigo?: FrigoMiniItem[];
  error?: string;
}

type Phase = 'loading' | 'choose' | 'scanning' | 'done' | 'error';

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
  const [frigo, setFrigo] = useState<FrigoMiniItem[]>([]);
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

  /* Applique un payload scan-zones (frais ou sauvegardé) — true si exploitable */
  const applyScanZones = useCallback((payload: ScanZonesResponse | null | undefined): boolean => {
    if (!payload?.success || !payload.member || !payload.zones?.length) return false;
    setMember(payload.member);
    setZones(payload.zones);
    setSmartShop(payload.smartShop ?? null);
    setFrigo(payload.frigo ?? []);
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
        setFrigo(json.frigo ?? []);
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
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#22e3c0]" aria-label="Chargement" />
      </div>
    );
  }

  /* ── Erreur (état hors-ligne explicite quand le réseau est coupé) ── */
  if (phase === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
          {failedOffline ? (
            <WifiOff className="mx-auto mb-3 h-10 w-10 text-amber-300" aria-hidden />
          ) : (
            <XCircle className="mx-auto mb-3 h-10 w-10 text-[#ff7a59]" aria-hidden />
          )}
          <h1 className="mb-2 text-lg font-bold text-white">
            {failedOffline ? 'Vous êtes hors ligne' : 'QR non reconnu'}
          </h1>
          <p className="mb-5 text-sm leading-relaxed text-white/60">{error}</p>
          {failedOffline && (
            <p className="mb-5 text-xs leading-relaxed text-white/45">
              Certaines fonctionnalités restent accessibles depuis vos QR déjà visités.
            </p>
          )}
          <button
            onClick={() => {
              setPhase('loading');
              window.location.reload();
            }}
            className="h-11 w-full rounded-xl bg-[#22e3c0]/15 text-sm font-semibold text-[#22e3c0] transition-colors hover:bg-[#22e3c0]/25"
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
      <div className="flex min-h-screen items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm rounded-3xl border border-[#22e3c0]/25 bg-[#22e3c0]/[0.06] p-6 text-center backdrop-blur-xl"
        >
          {offlineSince !== null && (
            <OfflineBanner savedAt={offlineSince} onRetry={retryLoad} />
          )}
          <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-[#22e3c0]" />
          {member && (
            <div className="mx-auto mb-3 flex justify-center">
              <MemberAvatar
                name={member.name}
                avatarColor={member.avatarColor}
                avatarUrl={member.hasPhoto ? member.avatarUrl : null}
                className="h-14 w-14 text-xl"
              />
            </div>
          )}
          <h1 className="mb-1 text-xl font-bold text-white">Bienvenue {member.name} !</h1>
          <p className="mb-5 text-sm text-white/65">
            Tu es identifié(e) — <span className="font-semibold text-white/85">{selectedZone.name}</span>
            {scannedCount > 1 ? ` (${scannedCount} scans enregistrés)` : ''}
          </p>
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
            className="mb-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#22e3c0]/15 text-sm font-semibold text-[#22e3c0] transition-colors hover:bg-[#22e3c0]/25"
          >
            <DoorOpen className="h-4 w-4" />
            Ouvrir le portail {selectedZone.name}
          </Link>
          {/* SMARTSHOP — PWA /shop : le token du membre EST l'autorisation → /shop?token=… */}
          <Link
            href={`/shop?token=${encodeURIComponent(token)}`}
            className="mb-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#6B46C1]/20 text-sm font-bold text-[#c4b5fd] transition-colors hover:bg-[#6B46C1]/30"
          >
            <ShoppingCart className="h-4 w-4" />
            Ouvrir SmartShop — Courses & Frigo
          </Link>
          <button
            onClick={() => setPhase('choose')}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
          >
            <MapPin className="h-4 w-4" />
            Changer de pièce
          </button>
          {/* MODE ADMIN — gestion du système par téléphone (propriétaire uniquement) */}
          {member?.isAdmin && (
            <button
              onClick={() => setAdminOpen(true)}
              className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#d4a853]/35 bg-[#d4a853]/10 text-sm font-bold text-[#d4a853] transition-colors hover:bg-[#d4a853]/20"
            >
              <ShieldCheck className="h-4 w-4" />
              Mode Admin — Gérer la maison
            </button>
          )}
          {/* V33 : l'onglet SmartShop embarqué est remplacé par le lien
              « Ouvrir SmartShop » ci-dessus → PWA /shop?token=… */}
          {/* FRIGO INTELLIGENT — résumé compact : produits qui expirent bientôt */}
          {frigo.length > 0 && (
            <div className="mt-5 text-left">
              <FrigoMiniCard
                items={frigo}
                accent="#8B5CF6"
                showSeeAll
                auth={{ memberToken: token }}
              />
            </div>
          )}

          {/* MODE ADMIN — panneau plein écran de gestion du système */}
          {adminOpen && member?.isAdmin && (
            <AdminPanel
              token={token}
              onClose={() => setAdminOpen(false)}
              onDataChanged={() => void refreshSmartShop()}
            />
          )}
        </motion.div>
      </div>
    );
  }

  /* ── Choix de la pièce ── */
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <OfflineBanner savedAt={offlineSince} onRetry={retryLoad} />

        <div className="mb-6 text-center">
          {member && (
            <div className="mx-auto mb-4 flex justify-center">
              <MemberAvatar
                name={member.name}
                avatarColor={member.avatarColor}
                avatarUrl={member.hasPhoto ? member.avatarUrl : null}
                className="h-16 w-16 text-2xl"
              />
            </div>
          )}
          <h1 className="mb-1.5 flex items-center justify-center gap-2 text-xl font-bold text-white">
            <QrCode className="h-5 w-5 text-[#22e3c0]" />
            Bonjour {member?.name ?? ''} !
          </h1>
          <p className="text-sm text-white/55">Où es-tu dans la maison ?</p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {zones.map((zone) => (
            <button
              key={zone.qrCode}
              onClick={() => void identify(zone)}
              disabled={phase === 'scanning'}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl border p-3 text-center transition-all ${
                phase === 'scanning' && selectedZone?.qrCode === zone.qrCode
                  ? 'border-[#22e3c0]/50 bg-[#22e3c0]/10'
                  : 'border-white/[0.08] bg-white/[0.04] hover:border-[#22e3c0]/30 hover:bg-white/[0.07]'
              } disabled:opacity-50`}
            >
              {phase === 'scanning' && selectedZone?.qrCode === zone.qrCode ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#22e3c0]" />
              ) : (
                <DoorOpen className="h-4 w-4 text-[#22e3c0]" />
              )}
              <span className="text-sm font-semibold text-white/85">{zone.name}</span>
            </button>
          ))}
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/35">
          Ta présence est enregistrée instantanément — la famille sait où tu es.
        </p>

        {/* MODE ADMIN — gestion du système par téléphone (propriétaire uniquement) */}
        {member?.isAdmin && (
          <button
            onClick={() => setAdminOpen(true)}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#d4a853]/35 bg-[#d4a853]/10 text-sm font-bold text-[#d4a853] transition-colors hover:bg-[#d4a853]/20"
          >
            <ShieldCheck className="h-4.5 w-4.5" />
            Mode Admin — Gérer la maison
          </button>
        )}

          {/* SMARTSHOP — carte lien vers la PWA /shop (remplace l'onglet embarqué) :
              le token du membre EST l'autorisation → /shop?token=… */}
          <Link
            href={`/shop?token=${encodeURIComponent(token)}`}
            className="mt-7 flex items-center gap-3 rounded-2xl border border-[#6B46C1]/35 bg-[#6B46C1]/[0.12] p-4 text-left transition-colors hover:bg-[#6B46C1]/20"
          >
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: 'linear-gradient(135deg, #6B46C1, #8B5CF6)' }}
              aria-hidden="true"
            >
              <ShoppingCart className="h-5 w-5 text-white" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-white">
                SmartShop — Courses & Frigo
                {smartShop?.list ? (
                  <span className="ml-1.5 rounded-full bg-[#22e3c0]/15 px-2 py-0.5 text-[10px] font-bold text-[#22e3c0]">
                    {smartShop.list.items.filter((i) => !i.isChecked).length} à acheter
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-white/60">
                Liste guidée, scanner de produits, promos, itinéraire et frigo automatique
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-white/50" />
          </Link>

        {/* MESSAGES VOCAUX personnalisés — « Mes messages » + famille (v25.0) */}
        <div className="mt-5 text-left">
          <div className="mb-2 flex items-center gap-2">
            <Mic className="h-4 w-4" style={{ color: '#22d3ee' }} />
            <h3 className="text-sm font-bold text-white">Messages vocaux</h3>
          </div>
          <VoiceMessagesInbox token={token} accent="#22d3ee" />
        </div>

        {/* FRIGO INTELLIGENT — résumé compact : produits qui expirent bientôt */}
        {frigo.length > 0 && (
          <div className="mt-5 text-left">
            <FrigoMiniCard
              items={frigo}
              accent="#8B5CF6"
              showSeeAll
              auth={{ memberToken: token }}
            />
          </div>
        )}

        {/* MODE ADMIN — panneau plein écran de gestion du système */}
        {adminOpen && member?.isAdmin && (
          <AdminPanel
            token={token}
            onClose={() => setAdminOpen(false)}
            onDataChanged={() => void refreshSmartShop()}
          />
        )}
      </motion.div>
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
    <main className="min-h-screen bg-[#07050f] text-white antialiased">
      <MemberScanClient token={token} />
    </main>
  );
}
