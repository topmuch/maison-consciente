'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BarChart3,
  Building2,
  Crown,
  CreditCard,
  Brain,
  Users,
  ScrollText,
  Shield,
  Plug,
  Settings,
  ClipboardCheck,
  ArrowLeft,
  LogOut,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════
   ADMIN SHELL — Interface superadmin DÉDIÉE

   Séparation totale avec le dashboard client :
   • route /admin (hors /dashboard), layout propre
   • thème graphite/or — visuellement distinct du néon client
   • aucune navigation client, aucun assistant vocal,
     aucun TemplateProvider, aucun module du foyer
   • accès contrôlé côté serveur par src/app/admin/layout.tsx
   ═══════════════════════════════════════════════════════ */

const ADMIN_NAV = [
  { tab: 'overview', label: 'Vue d\'ensemble', icon: BarChart3 },
  { tab: 'clients', label: 'Clients', icon: Building2 },
  { tab: 'subscriptions', label: 'Abonnements', icon: Crown },
  { tab: 'payments', label: 'Paiements', icon: CreditCard },
  { tab: 'ai-config', label: 'Configuration IA', icon: Brain },
  { tab: 'users', label: 'Utilisateurs', icon: Users },
  { tab: 'logs', label: 'Logs', icon: ScrollText },
  { tab: 'audit', label: 'Sécurité', icon: Shield },
  { tab: 'apis', label: 'APIs', icon: Plug },
  { tab: 'config', label: 'Paramètres', icon: Settings },
  { tab: 'checklist', label: 'Lancement', icon: ClipboardCheck },
] as const;

export function AdminShell({
  children,
  userName,
  userEmail,
}: {
  children: React.ReactNode;
  userName: string;
  userEmail: string;
}) {
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // même si la requête échoue, on purge la session côté client
    } finally {
      clearAuth();
      window.location.href = '/connexion/admin';
    }
  };

  return (
    <div className="theme-neon flex h-screen overflow-hidden bg-[#080d18] text-slate-200">
      {/* ─── Sidebar superadmin (desktop) ─── */}
      <aside className="hidden lg:flex lg:w-[264px] lg:flex-col lg:fixed lg:inset-y-0 bg-[#0b1120] border-r border-white/[0.06] z-40">
        {/* Ligne d'accent or — identité admin distincte du néon client */}
        <div className="h-1 bg-gradient-to-r from-[#fbbf24] via-[#f59e0b] to-[#b45309]" />

        {/* Marque */}
        <div className="px-5 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-[#fbbf24]/10 border border-[#fbbf24]/25">
              <ShieldCheck className="h-5 w-5 text-[#fbbf24]" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white leading-tight">QRdomotik</p>
              <p className="text-[10px] font-semibold tracking-[0.22em] text-[#fbbf24]/80 uppercase">
                Administration
              </p>
            </div>
          </div>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#fbbf24]/10 border border-[#fbbf24]/25 px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#fbbf24] uppercase">
            <Crown className="h-3 w-3" />
            Superadmin
          </span>
        </div>

        {/* Navigation admin uniquement */}
        <nav
          className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-1 scrollbar-luxe"
          aria-label="Navigation administration"
        >
          {ADMIN_NAV.map(({ tab, label, icon: Icon }) => {
            const active = activeTab === tab;
            return (
              <Link
                key={tab}
                href={`/admin?tab=${tab}`}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200',
                  active
                    ? 'bg-[#fbbf24]/[0.08] text-[#fbbf24] border border-[#fbbf24]/25'
                    : 'text-slate-400 border border-transparent hover:text-white hover:bg-white/[0.05]',
                )}
              >
                <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-[#fbbf24]' : 'text-slate-500')} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Pied : retour app + déconnexion */}
        <div className="px-3 pb-4 pt-3 border-t border-white/[0.06] flex flex-col gap-1">
          <Link
            href="/dashboard"
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-white/[0.05] transition-all duration-200"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Retour à l&apos;application</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-400/80 hover:text-red-400 hover:bg-red-500/[0.08] transition-all duration-200 disabled:opacity-50"
          >
            {loggingOut ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <LogOut className="h-4 w-4 shrink-0" />}
            <span>{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</span>
          </button>
        </div>
      </aside>

      {/* ─── Zone principale ─── */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[264px]">
        {/* Barre supérieure */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 h-16 px-4 sm:px-6 bg-[#0b1120]/90 backdrop-blur-xl border-b border-white/[0.06]">
          {/* Marque compacte (mobile) */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <ShieldCheck className="h-5 w-5 text-[#fbbf24]" />
            <span className="text-sm font-bold text-white">QRdomotik</span>
            <span className="rounded-full bg-[#fbbf24]/10 border border-[#fbbf24]/25 px-2 py-0.5 text-[9px] font-bold tracking-wider text-[#fbbf24] uppercase">
              Superadmin
            </span>
          </div>
          <p className="hidden lg:block text-xs text-slate-500">
            Console d&apos;administration — accès réservé aux superadministrateurs
          </p>

          {/* Utilisateur */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="text-right min-w-0 hidden sm:block">
              <p className="text-sm font-semibold text-white truncate max-w-[180px]">{userName}</p>
              <p className="text-[11px] text-[#fbbf24]/70 truncate">{userEmail}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 rounded-full border border-red-500/25 bg-red-500/[0.08] px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/[0.15] transition-all duration-200 disabled:opacity-50 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sortir
            </button>
          </div>
        </header>

        {/* Onglets admin (mobile) — la sidebar n'existe pas sous lg */}
        <div className="lg:hidden border-b border-white/[0.06] bg-[#0b1120]/70 px-3 py-2">
          <div className="flex gap-2 overflow-x-auto scrollbar-luxe">
            {ADMIN_NAV.map(({ tab, label, icon: Icon }) => {
              const active = activeTab === tab;
              return (
                <Link
                  key={tab}
                  href={`/admin?tab=${tab}`}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200',
                    active
                      ? 'bg-[#fbbf24]/[0.12] text-[#fbbf24] border border-[#fbbf24]/30'
                      : 'text-slate-400 border border-transparent hover:text-white hover:bg-white/[0.05]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Contenu */}
        <main className="flex-1 overflow-y-auto scrollbar-luxe">
          <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
          <footer className="px-4 sm:px-6 pb-8">
            <p className="text-center text-xs text-slate-600">
              QRdomotik — Console superadmin (espace isolé du dashboard client)
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
