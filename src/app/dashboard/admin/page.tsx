import { redirect } from 'next/navigation';

/* ═══════════════════════════════════════════════════════
   LEGACY REDIRECT — /dashboard/admin → /admin

   L'espace superadmin a été déplacé hors du dashboard
   client (séparation stricte des deux interfaces). Les
   anciens liens et marque-pages restent valables.
   ═══════════════════════════════════════════════════════ */

export default async function LegacyAdminRedirect({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  redirect(tab ? `/admin?tab=${encodeURIComponent(tab)}` : '/admin');
}
