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
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, use, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { CheckCircle2, DoorOpen, Loader2, MapPin, QrCode, XCircle } from 'lucide-react';
import { SmartShopSection } from '@/components/scan/smart-shop-section';
import { MemberAvatar } from '@/components/scan/family-widgets';
import type { PantryItem, PortalBudget, PurchaseHistoryItem } from '@/components/scan/portal-widgets';

interface SmartShopData {
  zoneSlug: string;
  list: { id: string; name: string; items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }> } | null;
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
}

interface ScanZonesResponse {
  success: boolean;
  member?: { name: string; avatarColor: string; avatarUrl?: string; hasPhoto?: boolean };
  zones?: Array<{ qrCode: string; name: string }>;
  smartShop?: SmartShopData | null;
  error?: string;
}

type Phase = 'loading' | 'choose' | 'scanning' | 'done' | 'error';

export function MemberScanClient({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [member, setMember] = useState<{
    name: string;
    avatarColor: string;
    avatarUrl?: string;
    hasPhoto?: boolean;
  } | null>(null);
  const [zones, setZones] = useState<Array<{ qrCode: string; name: string }>>([]);
  const [selectedZone, setSelectedZone] = useState<{ qrCode: string; name: string } | null>(null);
  const [smartShop, setSmartShop] = useState<SmartShopData | null>(null);
  const [error, setError] = useState<string>('');
  const [scannedCount, setScannedCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/family/scan-zones?token=${encodeURIComponent(token)}`);
        const json = (await res.json()) as ScanZonesResponse;
        if (cancelled) return;
        if (!res.ok || !json.success || !json.member || !json.zones?.length) {
          setError(json.error || 'QR personnel non reconnu');
          setPhase('error');
          return;
        }
        setMember(json.member);
        setZones(json.zones);
        setSmartShop(json.smartShop ?? null);
        setPhase('choose');
      } catch {
        if (!cancelled) {
          setError('Connexion impossible — réessayez');
          setPhase('error');
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const identify = useCallback(
    async (zone: { qrCode: string; name: string }) => {
      setSelectedZone(zone);
      setPhase('scanning');
      try {
        const res = await fetch('/api/family/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ zoneSlug: zone.qrCode, scanQrToken: token, source: 'qr_personnel' }),
        });
        const json = (await res.json()) as { success?: boolean; error?: string };
        if (!res.ok || !json.success) {
          setError(json.error || 'Identification impossible');
          setPhase('error');
          return;
        }
        setScannedCount((c) => c + 1);
        setPhase('done');
      } catch {
        setError('Connexion impossible — réessayez');
        setPhase('error');
      }
    },
    [token]
  );

  /* ── SmartShop : le scanner a pu modifier la liste / le budget →
        recharge silencieuse des données (sans toucher aux autres états) ── */
  const refreshSmartShop = useCallback(async () => {
    try {
      const res = await fetch(`/api/family/scan-zones?token=${encodeURIComponent(token)}`);
      const json = (await res.json()) as ScanZonesResponse;
      if (json?.success) setSmartShop(json.smartShop ?? null);
    } catch {
      /* silencieux — l'affichage reste sur les dernières données */
    }
  }, [token]);

  /* ── Chargement ── */
  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#22e3c0]" aria-label="Chargement" />
      </div>
    );
  }

  /* ── Erreur ── */
  if (phase === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
          <XCircle className="mx-auto mb-3 h-10 w-10 text-[#ff7a59]" />
          <h1 className="mb-2 text-lg font-bold text-white">QR non reconnu</h1>
          <p className="mb-5 text-sm leading-relaxed text-white/60">{error}</p>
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
          <Link
            href={`/scan/${selectedZone.qrCode}`}
            className="mb-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#22e3c0]/15 text-sm font-semibold text-[#22e3c0] transition-colors hover:bg-[#22e3c0]/25"
          >
            <DoorOpen className="h-4 w-4" />
            Ouvrir le portail {selectedZone.name}
          </Link>
          <button
            onClick={() => setPhase('choose')}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
          >
            <MapPin className="h-4 w-4" />
            Changer de pièce
          </button>
          {/* SmartShop — onglet → sous-onglets « Liste des courses » / « Scanner » */}
          {smartShop && (
            <div className="mt-5 text-left">
              <SmartShopSection
                accent="#22e3c0"
                list={smartShop.list}
                pantry={smartShop.pantry}
                budget={smartShop.budget}
                history={smartShop.history}
                zoneSlug={smartShop.zoneSlug}
                onListChanged={() => void refreshSmartShop()}
              />
            </div>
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

        {/* SmartShop — onglet → sous-onglets « Liste des courses » / « Scanner » */}
        {smartShop && (
          <div className="mt-7 text-left">
            <SmartShopSection
              accent="#22e3c0"
              list={smartShop.list}
              pantry={smartShop.pantry}
              budget={smartShop.budget}
              history={smartShop.history}
              zoneSlug={smartShop.zoneSlug}
              onListChanged={() => void refreshSmartShop()}
            />
          </div>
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
