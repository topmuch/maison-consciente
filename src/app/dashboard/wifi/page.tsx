"use client";

/* Onglet autonome « Wi-Fi du foyer » (v25.0) — module indépendant du menu principal */

import { Wifi, } from "lucide-react";
import { WifiPanel } from "@/components/maison/wifi-panel";

export default function WifiPanelPage() {
  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <Wifi className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Wi-Fi du foyer</h1>
            <p className="text-sm text-foreground/75 mt-1">Le réseau du foyer affiché sur le QR d'Entrée et le QR Maison.</p>
          </div>
        </div>
        <WifiPanel />
      </div>
    </div>
  );
}
