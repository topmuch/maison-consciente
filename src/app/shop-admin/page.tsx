/* ═══════════════════════════════════════════════════════════════
   /shop-admin — SMARTSHOP V2 ADMIN (QR Cuisine, écran autonome)

   Plein écran selon la spec : fond #07050f, sidebar 260 px Maellis
   (SmartShop · Frigo · Stats · Historique · Paramètres + avatar et
   Déconnexion en bas), contenu 3 onglets, 3 colonnes ≥ 1400 px.

   • Protégée par la session du foyer : sinon → /connexion.
   • /dashboard/smart-shop reste disponible dans le shell dashboard.
   ═══════════════════════════════════════════════════════════════ */

import type { Metadata, Viewport } from 'next';
import { Sora } from 'next/font/google';
import { SmartShopAdminV2 } from '@/components/smart-shop/admin-v2';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SmartShop Admin — Maellis',
  description: 'Pilotage des courses, du frigo et des prix — Maellis SmartShop v2.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#07050f',
};

export default function ShopAdminPage() {
  return (
    <div className={sora.className}>
      <SmartShopAdminV2 />
    </div>
  );
}
