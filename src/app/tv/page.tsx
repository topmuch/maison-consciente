/* ═══════════════════════════════════════════════════════════════
   MODE TV — page plein écran pour téléviseurs connectés

   À ouvrir dans le NAVIGATEUR DE LA TV (Samsung « Internet »,
   LG, Android TV…) :
   • /tv?v=<youtubeId>&title=…     → vidéo YouTube plein écran
   • /tv?media=/api/media%3Fid%3D… → fichier du foyer (bibliothèque)
     (seuls les chemins locaux /api/media sont acceptés)
   • /tv?pair=<token>              → TV PILOTÉE : connectée par QR
     (association /tv/pair) — le téléphone est la télécommande :
     vidéos de la pièce, play/pause, suivant, volume, déconnexion.

   Page SERVEUR : les paramètres sont lus côté serveur et passés
   en props au lecteur — l'HTML initial contient déjà le lecteur
   (aucun écran vide pendant l'hydratation sur les navigateurs TV).
   ═══════════════════════════════════════════════════════════════ */

import { prisma } from '@/lib/db';
import { TvPlayerClient } from '@/components/tv/tv-player-client';

export const dynamic = 'force-dynamic';

export interface TvPlaylistItem {
  youtubeId: string;
  title: string;
}

export default async function TvPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string; media?: string; title?: string; pair?: string }>;
}) {
  const { v, media, title, pair } = await searchParams;

  /* ── Mode TV PILOTÉE (association par QR) : playlist de la pièce ── */
  const pairToken = (pair || '').trim();
  if (pairToken) {
    let zoneSlug: string | null = null;
    let zoneName: string | null = null;
    let connectedBy: string | null = null;
    let playlist: TvPlaylistItem[] = [];

    try {
      const pairing = await prisma.tvPairing.findUnique({
        where: { pairingToken: pairToken },
        select: {
          status: true,
          connectedBy: true,
          zone: {
            select: {
              qrCode: true,
              name: true,
              youtubeItems: {
                select: { item: { select: { youtubeId: true, title: true } } },
                take: 40,
              },
            },
          },
        },
      });
      if (pairing?.zone) {
        zoneSlug = pairing.zone.qrCode;
        zoneName = pairing.zone.name;
        connectedBy = pairing.connectedBy;
        playlist = pairing.zone.youtubeItems
          .map((yz) => yz.item)
          .filter((it): it is { youtubeId: string; title: string } => Boolean(it.youtubeId))
          .slice(0, 40);
      }
    } catch {
      zoneSlug = null;
    }

    // Session inconnue / révoquée : retour à l'écran d'aide association
    if (!zoneSlug) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0b0817] p-8 text-center">
          <div>
            <p className="mb-3 text-2xl font-bold text-white">📺 Session TV terminée</p>
            <p className="max-w-md text-sm text-white/60">
              Association expirée ou inconnue. Régénérez l&apos;écran « Associer cette TV »
              puis scannez à nouveau le QR.
            </p>
          </div>
        </div>
      );
    }

    return (
      <TvPlayerClient
        videoId={playlist[0]?.youtubeId ?? null}
        title={playlist[0]?.title || `QRdomotik — TV ${zoneName}`}
        pairToken={pairToken}
        pairZoneSlug={zoneSlug}
        pairZoneName={zoneName}
        pairConnectedBy={connectedBy}
        playlist={playlist}
      />
    );
  }

  /* ── Mode direct (?v= ou ?media=) ── */
  let mediaPath: string | null = null;
  try {
    const decoded = media ? decodeURIComponent(media) : null;
    if (decoded && decoded.startsWith('/api/media') && !decoded.includes('..')) {
      mediaPath = decoded;
    }
  } catch {
    mediaPath = null;
  }

  const videoId = (v || '').trim() || null;
  const safeTitle = (title || '').trim().slice(0, 120) || 'Maellis — Mode TV';

  if (!videoId && !mediaPath) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0817] p-8 text-center">
        <div>
          <p className="mb-3 text-2xl font-bold text-white">📺 Mode TV QRdomotik</p>
          <p className="max-w-md text-sm leading-relaxed text-white/60">
            Ajoutez <code className="rounded bg-white/10 px-2 py-0.5">?v=ID_YOUTUBE</code> ou{' '}
            <code className="rounded bg-white/10 px-2 py-0.5">?media=/api/media?id=…</code> à
            l&apos;adresse pour lire une vidéo plein écran — ou connectez votre téléphone :
            ouvrez <code className="rounded bg-white/10 px-2 py-0.5">/tv/pair?zone=pièce</code>{' '}
            et scannez le QR affiché.
          </p>
        </div>
      </div>
    );
  }

  return <TvPlayerClient videoId={videoId} mediaUrl={mediaPath} title={safeTitle} />;
}
