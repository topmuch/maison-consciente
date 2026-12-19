'use client';

/* ═══════════════════════════════════════════════════════
   PAGE PLAYLISTS — /dashboard/playlists
   Gestion complète : playlists, bibliothèque, programmation.
   Route protégée (auth via layout dashboard).
   ═══════════════════════════════════════════════════════ */

import { PlaylistsManager } from '@/components/playlists/playlists-manager';

export default function DashboardPlaylistsPage() {
  return <PlaylistsManager />;
}
