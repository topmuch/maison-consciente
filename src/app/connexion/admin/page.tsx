'use client';

import { AuthPage } from '@/components/auth/auth-page';

/* ═══════════════════════════════════════════════════════
   MAELLIS — Connexion SUPERADMIN (espace séparé du client)
   Connexion seule : refuse tout compte sans le rôle « superadmin ».
   Page client classique → /connexion
   ═══════════════════════════════════════════════════════ */

export default function ConnexionAdminPage() {
  return (
    <AuthPage
      variant="admin"
      onBack={() => {
        if (typeof window !== 'undefined') {
          window.location.href = '/connexion';
        }
      }}
    />
  );
}
