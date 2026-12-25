/* ═══════════════════════════════════════════════════════════════
   /shop — SMARTSHOP V2 MOBILE (PWA, cible du QR SmartShop)

   Refonte complète v2 : splash, accueil photo 2×2, liste guidée,
   scanner EAN avec DING-DONG FORT, fiche produit (historique de
   prix, NutriScore), historique des tickets, favoris, clôture →
   frigo automatique.

   • Protégée par la session du foyer : si le téléphone n'est pas
     connecté → /connexion?next=/shop puis retour automatique.
   • /shop?ean=34009… : produit pré-scanné avec l'appareil photo
     natif → la fiche produit s'ouvre directement.
   • « Ajouter à l'écran d'accueil » → se comporte comme une app.
   ═══════════════════════════════════════════════════════════════ */

import type { Metadata, Viewport } from 'next';
import { Sora } from 'next/font/google';
import { MobileShopV2 } from '@/components/smart-shop/mobile-v2';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SmartShop — Maellis',
  description: 'Courses guidées, scan EAN, prix maîtrisés et frigo automatique — Maellis SmartShop v2.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#F5F5F0',
};

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const raw = typeof sp.ean === 'string' ? sp.ean.replace(/\s+/g, '') : '';
  const ean = /^[0-9]{6,14}$/.test(raw) ? raw : null;
  /* Token QR Personnel — /shop?token=… ouvert depuis le portail
     /m/<token> : autorise un membre de la famille sans session. */
  const token = typeof sp.token === 'string' && sp.token.trim() ? sp.token.trim() : null;

  return (
    <div className={sora.className}>
      {/* Preload images LCP — splash + 2 premières cards WebP (~40-90 Ko)
          : chargement quasi instantané même en 3G (v34) */}
      <link rel="preload" as="image" href="/smartshop/splash.webp" fetchPriority="high" />
      <link rel="preload" as="image" href="/smartshop/courses.webp" />
      <link rel="preload" as="image" href="/smartshop/scanner.webp" />
      <MobileShopV2 initialEan={ean} initialToken={token} />
    </div>
  );
}
