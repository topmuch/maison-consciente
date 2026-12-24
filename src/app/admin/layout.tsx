import { redirect } from 'next/navigation';
import { getOptionalAuthUser } from '@/lib/server-auth';
import { AdminShell } from '@/components/admin/admin-shell';

/* ═══════════════════════════════════════════════════════
   ADMIN LAYOUT — Garde serveur de l'espace superadmin

   Séparation stricte avec le dashboard client :
   • non connecté          → /connexion/admin
   • rôle ≠ superadmin     → /dashboard (espace client)
   • superadmin uniquement → AdminShell dédié (thème or/graphite)
   ═══════════════════════════════════════════════════════ */

export const metadata = {
  title: 'Administration — QRdomotik',
  description: 'Console superadmin — espace isolé du dashboard client',
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const authData = await getOptionalAuthUser();

  if (!authData) {
    redirect('/connexion/admin');
  }

  if (authData.user.role !== 'superadmin') {
    redirect('/dashboard');
  }

  return (
    <AdminShell
      userName={authData.user.name || authData.user.email}
      userEmail={authData.user.email}
    >
      {children}
    </AdminShell>
  );
}
