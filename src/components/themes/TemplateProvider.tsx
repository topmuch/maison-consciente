'use client';

import { useEffect, useState, createContext, useContext, useCallback, type ReactNode } from 'react';
import { getTemplate, type TemplateConfig } from '@/lib/templates-config';

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Template Provider

   Le choix enregistré (household.templateSlug) désigne le
   TEMPLATE QR des portails /scan/[slug] :
   • « nexus-modern » = template ancien — photo de la pièce
     en fond + halos violets/corail ;
   • « dark » = même architecture, fond noir pur sans images.

   Le DASHBOARD garde toujours le design Luxe historique :
   les variables CSS injectées sur le document root sont
   figées sur nexus-modern, quel que soit le choix QR.
   Persiste le choix vers le serveur (PUT /api/household/template)
   et le cache en localStorage pour l'instantanéité.
   ═══════════════════════════════════════════════════════ */

const STORAGE_KEY = 'maellis-template';

interface TemplateContextValue {
  template: TemplateConfig;
  setTemplate: (slug: string) => void;
  isTransitioning: boolean;
}

const TemplateContext = createContext<TemplateContextValue | null>(null);

export function useTemplate() {
  const ctx = useContext(TemplateContext);
  if (!ctx) throw new Error('useTemplate must be used within <TemplateProvider>');
  return ctx;
}

interface TemplateProviderProps {
  children: ReactNode;
  initialSlug?: string;
}

/** Load saved template slug from localStorage (safe for SSR) */
function getStoredSlug(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && TEMPLATES_BY_SLUG[stored]) return stored;
  } catch { /* localStorage unavailable */ }
  return null;
}

export function TemplateProvider({ children, initialSlug }: TemplateProviderProps) {
  const [currentSlug, setCurrentSlug] = useState<string>(() => {
    /* Le choix du FOYER (serveur) prime toujours sur le cache navigateur —
       SaaS : tous les membres voient le même template. Le localStorage
       n'est qu'un cache d'instantanéité entre deux chargements. */
    return initialSlug || getStoredSlug() || 'nexus-modern';
  });
  const [isTransitioning, setIsTransitioning] = useState(false);

  const template = getTemplate(currentSlug);

  /* Le dashboard est TOUJOURS en Luxe : le slug choisi ne pilote
     que l'habillage des pages QR (voir commentaire d'en-tête). */
  const dashboardTemplate = getTemplate('nexus-modern');

  // Inject CSS variables (figées sur le design Luxe du dashboard)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-template', dashboardTemplate.slug);
    root.style.setProperty('font-family', dashboardTemplate.fontFamily);

    // Enable transition for color changes
    root.style.setProperty('transition', 'background-color 0.3s ease, color 0.3s ease, border-color 0.3s ease');

    // Inject all CSS variables
    Object.entries(dashboardTemplate.cssVariables).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });

    // Le design Luxe du dashboard est sombre par définition
    root.classList.add('dark');

    // Cleanup transition after animation
    const timer = setTimeout(() => {
      root.style.removeProperty('transition');
    }, 500);
    return () => clearTimeout(timer);
  }, [dashboardTemplate]);

  const setTemplate = useCallback((slug: string) => {
    if (!TEMPLATES_BY_SLUG[slug]) return;

    setIsTransitioning(true);
    setCurrentSlug(slug);
    localStorage.setItem(STORAGE_KEY, slug);

    // Persist to server (fire-and-forget)
    fetch('/api/household/template', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateSlug: slug }),
    }).catch(() => { /* fire-and-forget */ });

    setTimeout(() => setIsTransitioning(false), 500);
  }, []);

  return (
    <TemplateContext.Provider value={{ template, setTemplate, isTransitioning }}>
      {children}
    </TemplateContext.Provider>
  );
}

// Quick lookup for validation
const TEMPLATES_BY_SLUG: Record<string, boolean> = {
  'nexus-modern': true,
  'dark': true,
  'luxury-gold': true,
  'family-warmth': true,
  'noel-festif': true,
  'halloween-spooky': true,
};
