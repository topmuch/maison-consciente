"use client";

/* Onglet autonome « Tâches familiales » (v25.0) — module indépendant du menu principal */

import { ClipboardList, } from "lucide-react";
import { TasksPanel } from "@/components/maison/tasks-panel";

export default function TasksPanelPage() {
  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <ClipboardList className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Tâches familiales</h1>
            <p className="text-sm text-foreground/75 mt-1">Les tâches « Je prends / Fait » du foyer — coche-les depuis le dashboard ou les QR.</p>
          </div>
        </div>
        <TasksPanel />
      </div>
    </div>
  );
}
