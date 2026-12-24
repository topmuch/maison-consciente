'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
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
  LogOut,
  Loader2,
  Sun,
  Moon,
  ChevronRight,
} from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { APP_VERSION } from '@/lib/app-version';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════
   ADMIN SHELL — Interface superadmin

   Identité visuelle = dashboard client (thème néon :
   violet profond, cyan électrique, corail) avec le badge
   or « Superadmin » comme seul marqueur distinctif.

   • route /admin (hors /dashboard), layout + garde serveur
   • logo de la plateforme + toggle mode sombre (cohérence
     avec l'espace client)
   • aucune navigation client, aucun assistant vocal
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
  const { setTheme } = useTheme();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Le néon s'ouvre en mode sombre par défaut (comme le dashboard client)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    try {
      if (!localStorage.getItem('theme')) {
        setTheme('dark');
      }
    } catch {
      // localStorage indisponible — on garde le thème courant
    }
  }, []);

  const activeLabel = ADMIN_NAV.find((n) => n.tab === activeTab)?.label || 'Vue d\'ensemble';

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

  const navLinkCls = (active: boolean) =>
    cn(
      'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200',
      active
        ? 'neon-nav-active'
        : 'text-[#c9bce4] hover:text-white hover:bg-[rgba(255,255,255,0.07)]',
    );

  const iconCls = (active: boolean) =>
    cn(
      'h-5 w-5 shrink-0 transition-colors duration-200',
      active ? 'text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]' : 'text-[#9d8ec4]',
    );

  return (
    <div className="theme-neon flex h-screen overflow-hidden neon-bg transition-colors duration-200">
      {/* ─── Sidebar superadmin (desktop) — même gabarit que le client ─── */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 neon-sidebar border-r border-[#a855f7]/20 shadow-[2px_0_30px_rgba(0,0,0,0.35)] transition-colors duration-200 z-40">
        {/* Néon multi-color accent line (identique au client) */}
        <div className="h-1 bg-gradient-to-r from-[#00e5d0] via-[#a855f7] to-[#ff6b4a]" />

        {/* Logo de la plateforme + badge superadmin */}
        <div className="px-4 pt-5 pb-3">
          <img
            src="/qrdomotik-logo-white.png"
            alt="QRdomotik — Administration"
            className="h-14 w-auto"
          />
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#fbbf24]/10 border border-[#fbbf24]/25 px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#fbbf24] uppercase">
            <Crown className="h-3 w-3" />
            Superadmin
          </span>
        </div>

        {/* Profil */}
        <div className="px-4 pb-3">
          <div className="flex items-center gap-3 rounded-xl bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.08)] px-3 py-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#fbbf24]/25 to-[#a855f7]/25 text-[#fbbf24]">
              <Shield className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white truncate">{userName}</p>
              <p className="text-xs text-[#fbbf24]/70 truncate">{userEmail}</p>
            </div>
          </div>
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
                className={navLinkCls(active)}
              >
                <Icon className={iconCls(active)} />
                <span>{label}</span>
                {active && <ChevronRight className="ml-auto h-4 w-4 text-white/90" />}
              </Link>
            );
          })}
        </nav>

        {/* Pied : déconnexion (le retour à l'app client a été retiré) */}
        <div className="px-3 pb-4 pt-3 border-t border-[rgba(255,255,255,0.08)]">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#ff6b4a] hover:bg-[#ff6b4a]/10 transition-all duration-200 disabled:opacity-50"
          >
            {loggingOut ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <LogOut className="h-4 w-4 shrink-0" />}
            <span>{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</span>
          </button>
        </div>
      </aside>

      {/* ─── Zone principale ─── */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[260px]">
        {/* Barre supérieure */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 h-16 px-4 sm:px-6 border-b border-border bg-background/70 backdrop-blur-xl transition-colors duration-200">
          {/* Marque compacte (mobile) */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <img src="/qrdomotik-logo-white.png" alt="QRdomotik" className="h-8 w-auto" />
            <span className="rounded-full bg-[#fbbf24]/10 border border-[#fbbf24]/25 px-2 py-0.5 text-[9px] font-bold tracking-wider text-[#fbbf24] uppercase">
              Superadmin
            </span>
          </div>
          <p className="hidden lg:block text-xs text-muted-foreground">
            Console d&apos;administration — accès réservé aux superadministrateurs
          </p>

          <div className="flex items-center gap-2">
            {/* Mode sombre / clair — identique au client */}
            <button
              type="button"
              onClick={() => setTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}
              className="h-9 w-9 rounded-full text-muted-foreground hover:bg-muted transition-colors flex items-center justify-center"
              title="Mode clair / sombre"
              aria-label="Basculer le mode clair ou sombre"
            >
              {mounted ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="text-right min-w-0 hidden sm:block">
              <p className="text-sm font-semibold text-foreground truncate max-w-[180px]">{userName}</p>
              <p className="text-[11px] text-[#fbbf24]/70 truncate">{userEmail}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 rounded-full border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 px-3 py-1.5 text-xs font-medium text-[#ff6b4a] hover:bg-[#ff6b4a]/20 transition-all duration-200 disabled:opacity-50 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sortir
            </button>
          </div>
        </header>

        {/* Onglets admin (mobile) — la sidebar n'existe pas sous lg */}
        <div className="lg:hidden border-b border-border bg-background/60 px-3 py-2">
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
                      ? 'neon-nav-active'
                      : 'text-[#c9bce4] border border-transparent hover:text-white hover:bg-[rgba(255,255,255,0.07)]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Contenu — élargi (max-w-7xl, aligné sur le client) */}
        <main className="flex-1 overflow-y-auto neon-bg transition-colors duration-200">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
            {/* Fil d'Ariane — même style que le client */}
            <nav
              aria-label="Fil d'Ariane"
              className="flex items-center gap-2 mb-5 text-[11px] font-bold tracking-[0.2em] uppercase"
            >
              <span className="text-[#ff6b4a]">Admin</span>
              <span className="text-muted-foreground/50 font-normal" aria-hidden="true">/</span>
              <span className="text-foreground">{activeLabel}</span>
            </nav>

            {children}
          </div>

          <footer className="px-4 sm:px-6 lg:px-8 pb-8">
            <div className="max-w-7xl mx-auto mt-6 pt-4 border-t border-border">
              <p className="text-center text-xs text-muted-foreground">
                QRdomotik — Maison Consciente &copy; {new Date().getFullYear()}
                <span className="ml-2 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium tracking-wide text-cyan-400/90">
                  v{APP_VERSION}
                </span>
                <span className="ml-2 rounded-full bg-[#fbbf24]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#fbbf24]">
                  Console Superadmin
                </span>
              </p>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
