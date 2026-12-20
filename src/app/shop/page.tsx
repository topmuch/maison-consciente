'use client';

/* ═══════════════════════════════════════════════════════════════
   /shop — MODE COURSES AUTONOME (cible du QR SmartShop)

   Le foyer imprime le QR « SmartShop » (module Zones & QR) et le
   colle sur le frigo / le carnet : un scan avec n'importe quel
   téléphone ouvre CETTE page en plein écran — le scanner EAN démarre
   directement, sans passer par le dashboard.

   • Protégée par la session du foyer (comme le dashboard) : si le
     téléphone n'est pas connecté → /connexion?next=/shop puis retour
     automatique ici après connexion.
   • Même moteur que le mode courses du dashboard : panier hors-ligne
     (localStorage), total estimé en direct, clôture → ticket, stock,
     historique des prix.
   • /shop?ean=34009… : produit pré-scanné avec l'appareil photo
     natif du téléphone → la fiche produit s'ouvre directement.
   • Astuce : « Ajouter à l'écran d'accueil » du navigateur → se
     comporte comme une app plein écran.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { Loader2, ShoppingCart } from 'lucide-react';
import { ScanSession } from '@/components/smart-shop/scan-session';

interface ShopList {
  id: string;
  name: string;
  budgetCents?: number;
  spentCents?: number;
  storeName?: string | null;
}

export default function ShopPage() {
  const [ready, setReady] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [list, setList] = useState<ShopList | null>(null);
  const [initialEan, setInitialEan] = useState<string | null>(null);

  useEffect(() => {
    // Produit pré-scanné via l'appareil photo natif : /shop?ean=…
    const params = new URLSearchParams(window.location.search);
    const rawEan = params.get('ean');
    const ean = rawEan && /^[0-9]{6,14}$/.test(rawEan.replace(/\s+/g, ''))
      ? rawEan.replace(/\s+/g, '')
      : null;
    if (ean) setInitialEan(ean);

    const load = async () => {
      try {
        const res = await fetch('/api/smart-shop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get-lists' }),
        });
        if (res.status === 401) {
          // Pas connecté sur cet appareil → connexion puis retour ici
          setRedirecting(true);
          window.location.href =
            '/connexion?next=' + encodeURIComponent(ean ? `/shop?ean=${ean}` : '/shop');
          return;
        }
        const data = await res.json().catch(() => null);
        const lists: Array<Record<string, unknown>> = data?.lists ?? [];
        const active = lists.find((l) => l.status === 'active') ?? null;
        if (active) {
          setList({
            id: String(active.id ?? ''),
            name: String(active.name ?? 'Courses'),
            budgetCents: Number(active.budgetCents ?? 0),
            spentCents: Number(active.spentCents ?? 0),
            storeName: (active.storeName as string | null) ?? null,
          });
        }
      } catch {
        // Réseau indisponible : le mode courses reste utilisable
        // (panier local + clôture mise en file jusqu'au retour du réseau)
      } finally {
        setReady(true);
      }
    };
    void load();
     
  }, []);

  if (redirecting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0b0817] text-white/60">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
        <p className="text-sm">Connexion requise — redirection vers la page de connexion…</p>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0b0817] text-white/60">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15">
          <ShoppingCart className="h-7 w-7 text-emerald-400" />
        </div>
        <Loader2 className="h-5 w-5 animate-spin text-emerald-400/70" />
        <p className="text-sm">Ouverture du mode courses…</p>
      </div>
    );
  }

  return (
    <ScanSession
      open
      standalone
      onClose={() => {
        window.location.href = '/dashboard?view=smart-shop';
      }}
      activeList={list}
      initialEan={initialEan}
    />
  );
}
