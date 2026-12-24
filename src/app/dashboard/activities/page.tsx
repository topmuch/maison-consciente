"use client";

/* Onglet autonome « Activités » (v25.0) — module indépendant du menu principal */

import { PartyPopper, } from "lucide-react";
import { ActivitiesPanel } from "@/components/maison/activities-panel";

export default function ActivitiesPanelPage() {
  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <PartyPopper className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Activités</h1>
            <p className="text-sm text-foreground/75 mt-1">Activités et sorties du foyer, partenaires et horaires — visibles dans le QR Salon.</p>
          </div>
        </div>
        <ActivitiesPanel />
      </div>
    </div>
  );
}
