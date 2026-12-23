'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// ═══════════════════════════════════════════════════════════════
// ASSISTANT NAME CONTEXT — nom de l'assistant du foyer, côté client
//
// Le foyer personnalise le nom (ex. « Amina ») dans Dashboard →
// Paramètres → Voix. Ce contexte charge le nom une seule fois via
// l'API publique /api/assistant-name et le distribue aux widgets
// du portail QR (suggestions, bien-être, playlists…).
// ═══════════════════════════════════════════════════════════════

const AssistantNameContext = createContext<string>('Maellis');

export function AssistantNameProvider({
  zoneSlug,
  children,
}: {
  zoneSlug?: string;
  children: ReactNode;
}) {
  const [name, setName] = useState<string>('Maellis');

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/assistant-name${zoneSlug ? `?zoneSlug=${encodeURIComponent(zoneSlug)}` : ''}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        if (typeof d?.name === 'string' && d.name.trim()) setName(d.name.trim());
      })
      .catch(() => {
        /* défaut silencieux */
      });
    return () => {
      cancelled = true;
    };
  }, [zoneSlug]);

  return <AssistantNameContext.Provider value={name}>{children}</AssistantNameContext.Provider>;
}

/** Nom courant de l'assistant du foyer (ex. « Amina »). */
export function useAssistantName(): string {
  return useContext(AssistantNameContext);
}
