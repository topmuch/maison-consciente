'use client';

import { AuthPage } from '@/components/auth/auth-page';

/* ═══════════════════════════════════════════════════════
   MAELLIS — Connexion CLIENT (foyers)
   Design split-screen : infos à gauche, formulaire à droite.
   La connexion superadmin est séparée → /connexion/admin
   ═══════════════════════════════════════════════════════ */

export default function ConnexionPage() {
  return (
    <AuthPage
      onBack={() => {
        if (typeof window !== 'undefined') {
          window.location.href = '/';
        }
      }}
    />
  );
}
