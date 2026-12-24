"use client";

/* Onglet autonome « Menu du jour » (v25.0) — module indépendant du menu principal */

import { UtensilsCrossed, } from "lucide-react";
import { MenuPanel } from "@/components/maison/menu-panel";

export default function MenuPanelPage() {
  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <UtensilsCrossed className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Menu du jour</h1>
            <p className="text-sm text-foreground/75 mt-1">Le menu de la semaine (midi/soir), diffusé dans le QR Cuisine et annoncé par Amina.</p>
          </div>
        </div>
        <MenuPanel />
      </div>
    </div>
  );
}
