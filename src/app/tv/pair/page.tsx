/* ═══════════════════════════════════════════════════════════════
   ASSOCIATION TV PAR QR — page double rôle

   • /tv/pair?zone=<slug de pièce>  → ÉCRAN TV (à ouvrir dans le
     navigateur de la TV) : crée une session valable 10 minutes,
     affiche un grand QR + le code à 12 chiffres, attend le scan ;
     dès la connexion → lecteur piloté /tv?pair=<token>.
   • /tv/pair?token=<token>         → TÉLÉPHONE (ouverture par la
     caméra native) : « Connecter cette TV ? » puis confirmation.
   • Sans paramètre                 → aide (comment associer).

   Page SERVEUR : la pièce est résolue côté serveur (nom + foyer)
   pour un premier rendu complet sans écran vide sur les TV lentes.
   ═══════════════════════════════════════════════════════════════ */

import { prisma } from "@/lib/db";
import { TvPairDisplay } from '@/components/tv/tv-pair-display';
import { TvPairConfirm } from '@/components/tv/tv-pair-confirm';
import { QrdomotikMark } from '@/components/tv/qrdomotik-mark';

export const dynamic = 'force-dynamic';

export default async function TvPairPage({
  searchParams,
}: {
  searchParams: Promise<{ zone?: string; token?: string }>;
}) {
  const { zone: zoneSlug, token } = await searchParams;
  const cleanToken = (token || '').trim();
  const cleanZone = (zoneSlug || '').trim();

  /* ── Rôle TÉLÉPHONE : le QR de la TV a été scanné (caméra native) ── */
  if (cleanToken) {
    let info: { zoneName: string | null; householdName: string | null; status: string } | null = null;
    try {
      const pairing = await prisma.tvPairing.findUnique({
        where: { pairingToken: cleanToken },
        select: { status: true, zoneName: true, household: { select: { name: true } } },
      });
      if (pairing) {
        info = {
          zoneName: pairing.zoneName,
          householdName: pairing.household?.name ?? null,
          status: pairing.status,
        };
      }
    } catch {
      info = null;
    }
    return <TvPairConfirm token={cleanToken} info={info} />;
  }

  /* ── Rôle TV : écran d'association d'une pièce ── */
  if (cleanZone) {
    let zoneInfo: { zoneName: string; householdName: string } | null = null;
    try {
      const zone = await prisma.zone.findUnique({
        where: { qrCode: cleanZone },
        select: { name: true, household: { select: { name: true } } },
      });
      if (zone) zoneInfo = { zoneName: zone.name, householdName: zone.household.name };
    } catch {
      zoneInfo = null;
    }

    if (!zoneInfo) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#0b0817] p-8">
          <div className="text-center">
            <QrdomotikMark className="mx-auto mb-5" />
            <p className="mb-3 text-2xl font-bold text-white">Pièce inconnue</p>
            <p className="max-w-md text-sm leading-relaxed text-white/55">
              Le lien d&apos;association est incomplet. Scannez à nouveau le QR de la pièce
              avec le téléphone puis appuyez sur « Diffuser sur TV ».
            </p>
          </div>
        </main>
      );
    }

    return <TvPairDisplay zoneSlug={cleanZone} zoneName={zoneInfo.zoneName} householdName={zoneInfo.householdName} />;
  }

  /* ── Aide : comment associer une TV ── */
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b0817] p-8">
      <div className="max-w-lg text-center">
        <QrdomotikMark className="mx-auto mb-6" />
        <h1 className="mb-4 text-3xl font-bold text-white">Associer votre TV</h1>
        <p className="mb-6 text-sm leading-relaxed text-white/60">
          Deux façons de connecter votre téléphone à la TV de la maison :
        </p>
        <ol className="mx-auto mb-8 max-w-md space-y-3 text-left">
          <li className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-sm font-bold text-white">
              <span className="mr-2 text-[var(--accent-primary,#d4a853)]">1.</span>
              Depuis le téléphone
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-white/60">
              Scannez le QR de la pièce (Salon…) puis appuyez sur « Diffuser sur TV » →
              « Scanner le QR de la TV » ou « Entrer le code » affiché sur l&apos;écran TV.
            </p>
          </li>
          <li className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-sm font-bold text-white">
              <span className="mr-2 text-[var(--accent-primary,#d4a853)]">2.</span>
              Sur l&apos;écran de la TV
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-white/60">
              Ouvrez le navigateur Internet de la TV sur cette page avec le lien de la pièce :
              <code className="ml-1 rounded bg-white/10 px-2 py-0.5 text-[12px]">/tv/pair?zone=&lt;pièce&gt;</code>
            </p>
          </li>
        </ol>
        <p className="text-xs text-white/35">QRdomotik — Votre maison intelligente</p>
      </div>
    </main>
  );
}
