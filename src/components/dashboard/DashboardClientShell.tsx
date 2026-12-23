'use client';

import { useState, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useAuthStore } from '@/store/auth-store';
import { FloatingMaellisAssistant } from '@/components/voice/floating-assistant';
import { VoiceAnnouncements } from '@/components/voice/voice-announcements';
import { VoiceMuteButton } from '@/components/voice/voice-mute-button';
import { useAppStore } from '@/store/app-store';
import { findModuleByPathname } from '@/lib/modules-catalog';
import { APP_VERSION } from '@/lib/app-version';
import {
  LayoutDashboard,
  LayoutGrid,
  Grid3X3,
  Settings,
  User,
  Users,
  Search,
  Bell,
  Sun,
  Moon,
  Menu,
  ChevronRight,
  Home,
  Sparkles,
  Crown,
  CreditCard,
  Brain,
  MessageSquare,
  MapPin,
  BookOpen,
  Clock,
  ShoppingCart,
  Tablet,
  Youtube,
  Radio,
  Newspaper,
  LifeBuoy,
  Siren,
  CalendarDays,
  Boxes,
  AlarmClock,
  LogOut,
  Building2,
  Clapperboard,
  ScrollText,
  Shield,
  Plug,
  ClipboardCheck,
  ArrowLeft,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { TemplateProvider } from '@/components/themes/TemplateProvider';
import { SessionSync } from '@/components/auth/session-sync';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════
   MAELLIS — Neon Dashboard Shell

   Client wrapper providing TemplateProvider, sidebar,
   header with dark/light mode toggle, breadcrumb and
   responsive layout.

   Design: neon purple dashboard — deep violet surfaces,
   electric cyan brand, coral/orange active states, with
   full light & dark mode support.
   ═══════════════════════════════════════════════════════ */

/* ─── Types ─── */
export interface DashboardShellProps {
  children: ReactNode;
  userName: string;
  userRole?: string;
  userAvatar?: string | null;
  householdName: string;
  initialTemplateSlug?: string;
}

/* ─── Navigation Config ─── */
/* MULTI-PAGES : chaque module pointe vers sa VRAIE page (/dashboard/<module>).
   La vue du store est alignée par ModuleView à l'ouverture de la page ; les
   anciens liens /dashboard?view=… restent supportés par /dashboard (legacy). */
type NavEntry = {
  icon: React.ElementType;
  label: string;
  href: string;
  view?: string; // present for ?view= module links
};

const NAV_MAIN: NavEntry[] = [
  { icon: LayoutDashboard, label: 'Dashboard', href: '/dashboard' },
];

const NAV_MODULES: NavEntry[] = [
  { icon: LayoutGrid, label: 'Tous les modules', href: '/dashboard/modules' },
  // Menu du jour + WiFi + ville : nommé avec les mots du
  // foyer (l'entrée s'appelait « Module maison » — personne ne la reconnaissait)
  { icon: Home, label: 'Menu du jour & WiFi', href: '/dashboard/maison', view: 'maison' },
  { icon: MapPin, label: 'Zones & QR', href: '/dashboard/zones', view: 'zones' },
  { icon: Youtube, label: 'YouTube', href: '/dashboard/youtube', view: 'youtube' },
  { icon: Radio, label: 'Radio', href: '/dashboard/radio', view: 'radio' },
  { icon: Newspaper, label: 'Infos', href: '/dashboard/infos', view: 'infos' },
  { icon: CalendarDays, label: 'Agenda', href: '/dashboard/agenda', view: 'agenda' },
  // Scanner : fusionné dans Smart Shop (mode courses : scan → prix → caisse)
  { icon: MessageSquare, label: 'Mur Familial', href: '/dashboard/messages', view: 'messages' },
  { icon: BookOpen, label: 'Recettes', href: '/dashboard/recipes', view: 'recipes' },
  { icon: ShoppingCart, label: 'Smart Shop', href: '/dashboard/smart-shop', view: 'smart-shop' },
  { icon: LifeBuoy, label: 'Vie pratique', href: '/dashboard/life-hub', view: 'life-hub' },
  { icon: Siren, label: 'Panique', href: '/dashboard/panic', view: 'panic' },
  { icon: Clapperboard, label: 'Playlists & Films', href: '/dashboard/playlists' },
  { icon: Boxes, label: 'Stock maison', href: '/dashboard/stock', view: 'stock' },
  { icon: AlarmClock, label: 'Rappels', href: '/dashboard/reminders', view: 'reminders' },
  { icon: Clock, label: 'Historique', href: '/dashboard/interactions', view: 'interactions' },
  { icon: Tablet, label: 'Tablette', href: '/dashboard/display', view: 'display' },
];

const NAV_ACCOUNT: NavEntry[] = [
  { icon: Grid3X3, label: 'Widgets', href: '/dashboard/widgets' },
  { icon: User, label: 'Famille', href: '/dashboard/family' },
  { icon: CreditCard, label: 'Abonnement', href: '/dashboard/pricing', view: 'pricing' },
  { icon: Settings, label: 'Paramètres', href: '/dashboard/settings' },
];

/* ─── Sub-Navigation (Settings children) ─── */
const SETTINGS_SUB_ITEMS = [
  { label: 'Voix', href: '/dashboard/settings/voice' },
  { label: 'Santé', href: '/dashboard/settings/health' },
  { label: 'Connaissances', href: '/dashboard/settings/knowledge' },
  { label: 'Activités', href: '/dashboard/settings/activities' },
] as const;

/* ─── Superadmin Sub-Navigation ─── */
const ADMIN_SUB_ITEMS = [
  { label: 'Vue d\'ensemble', icon: LayoutDashboard, tab: 'overview' },
  { label: 'Clients', icon: Users, tab: 'clients' },
  { label: 'Abonnements', icon: Crown, tab: 'subscriptions' },
  { label: 'Paiements', icon: CreditCard, tab: 'payments' },
  { label: 'Configuration IA', icon: Brain, tab: 'ai-config' },
] as const;

/* ─── Full admin tabs (sidebar admin mode) — mirrors AdminDashboard tabs ─── */
const ADMIN_TABS = [
  { tab: 'overview', label: 'Vue d\'ensemble', icon: LayoutDashboard },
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

/* ─── Helpers ─── */
function isActive(pathname: string, href: string) {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname.startsWith(href);
}

function getInitials(name: string) {
  return name
    .split(' ')
    .map((w) => w.charAt(0))
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/* ─── User Menu (avatar + dropdown with logout) ─── */
function UserMenu({
  userName,
  userRole,
  userAvatar,
}: {
  userName: string;
  userRole?: string;
  userAvatar?: string | null;
}) {
  const router = useRouter();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const [loggingOut, setLoggingOut] = useState(false);
  const initials = getInitials(userName);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // even if the request fails, clear the client session
    } finally {
      clearAuth();
      try {
        localStorage.removeItem('maellis-onboarding');
      } catch {
        // ignore
      }
      router.replace('/connexion');
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#00e5d0]/60"
          aria-label={`Menu de ${userName}`}
        >
          <Avatar
            className="h-9 w-9 cursor-pointer ring-2 ring-[#00e5d0]/30 hover:ring-[#00e5d0]/60 transition-all"
          >
            {userAvatar && <AvatarImage src={userAvatar} alt={userName} />}
            <AvatarFallback className="bg-gradient-to-br from-[#00e5d0]/20 to-[#a855f7]/20 text-[#00e5d0] text-xs font-semibold">
              {initials}
            </AvatarFallback>
          </Avatar>
          <span
            className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[#3ee6a0] ring-2 ring-background shadow-[0_0_8px_rgba(62,230,160,0.9)]"
            title="En ligne"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-56 rounded-xl border border-white/[0.08] bg-[#120a1f]/95 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.5)]"
      >
        <DropdownMenuLabel className="px-3 py-2.5">
          <p className="text-sm font-semibold text-white truncate">{userName}</p>
          <p className="text-[11px] text-[#00e5d0]/70 truncate capitalize">{userRole || ''}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-white/[0.08]" />
        <DropdownMenuItem
          onClick={() => router.push('/dashboard/settings')}
          className="gap-2 px-3 py-2.5 text-sm text-[#c9bce4] focus:bg-white/[0.06] focus:text-white cursor-pointer"
        >
          <Settings className="h-4 w-4" />
          Paramètres
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => router.push('/dashboard/pricing')}
          className="gap-2 px-3 py-2.5 text-sm text-[#c9bce4] focus:bg-white/[0.06] focus:text-white cursor-pointer"
        >
          <CreditCard className="h-4 w-4" />
          Abonnement
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-white/[0.08]" />
        <DropdownMenuItem
          onClick={handleLogout}
          disabled={loggingOut}
          className="gap-2 px-3 py-2.5 text-sm text-[#ff6b4a] focus:bg-[#ff6b4a]/10 focus:text-[#ff6b4a] cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          {loggingOut ? 'Déconnexion…' : 'Se déconnecter'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function getBreadcrumbLabel(pathname: string, currentView?: string): string {
  if (pathname.startsWith('/dashboard/admin')) return 'Superadmin';
  if (pathname.startsWith('/dashboard/modules')) return 'Tous les modules';
  // Routes réelles des modules (multi-pages) — résolues via le catalogue
  const moduleEntry = findModuleByPathname(pathname);
  if (moduleEntry) return moduleEntry.label;
  if (pathname === '/dashboard' && currentView && VIEW_LABELS[currentView]) {
    return VIEW_LABELS[currentView];
  }
  return 'Accueil';
}

/* Human labels for the module views (breadcrumb) */
const VIEW_LABELS: Record<string, string> = {
  zones: 'Zones & QR',
  'zone-detail': 'Zones & QR',
  'zone-edit': 'Zones & QR — modifier une zone',
  maison: 'Menu du jour & WiFi',
  youtube: 'YouTube',
  radio: 'Radio',
  infos: 'Infos & Actualités',
  agenda: 'Agenda',
  stock: 'Stock maison',
  reminders: 'Rappels programmés',
  scan: 'Scanner',
  messages: 'Mur Familial',
  recipes: 'Recettes',
  'smart-shop': 'Smart Shop',
  panic: 'Panique',
  interactions: 'Historique',
  display: 'Tablette',
  pricing: 'Abonnement',
  billing: 'Abonnement',
  settings: 'Paramètres',
  onboarding: 'Configuration guidée',
};

/* ─── Theme Toggle Button ─── */
function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch — standard React pattern for client-only UI
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9 rounded-full text-muted-foreground hover:bg-muted"
      >
        <Sun className="h-4 w-4" />
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="h-9 w-9 rounded-full text-muted-foreground hover:text-[#00e5d0] hover:bg-[#00e5d0]/10 transition-colors"
      title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
      aria-label={theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}
    >
      {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

/* ─── Sidebar Navigation ─── */
function NavEntryLink({
  item,
  active,
  onItemClick,
}: {
  item: NavEntry;
  active: boolean;
  onItemClick?: () => void;
}) {
  const setView = useAppStore((s) => s.setView);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      onClick={() => {
        // Instant view switch (URL sync happens in /dashboard page effect)
        if (item.view) setView(item.view as never);
        else if (item.href === '/dashboard') setView('dashboard');
        onItemClick?.();
      }}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200',
        active
          ? 'neon-nav-active'
          : 'text-[#c9bce4] hover:text-white hover:bg-[rgba(255,255,255,0.07)]'
      )}
    >
      <Icon
        className={cn(
          'h-5 w-5 shrink-0 transition-colors duration-200',
          active ? 'text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.4)]' : 'text-[#9d8ec4]'
        )}
      />
      <span>{item.label}</span>
      {active && <ChevronRight className="ml-auto h-4 w-4 text-white/90" />}
    </Link>
  );
}

/* Views that belong to the « Zones & QR » nav item */
const ZONES_GROUP_VIEWS = ['zones', 'zone-detail', 'onboarding'];

function NavSection({
  title,
  items,
  pathname,
  currentView,
  onItemClick,
}: {
  title: string;
  items: NavEntry[];
  pathname: string;
  currentView: string;
  onItemClick?: () => void;
}) {
  return (
    <>
      <p className="px-3 pt-2 pb-1.5 text-[10px] font-bold tracking-[0.22em] text-white/30 uppercase select-none">
        {title}
      </p>
      {items.map((item) => {
        const [path] = item.href.split('?');

        let active: boolean;
        if (item.view) {
          // Module link — active quand la vue affichée correspond ET que l'URL
          // est sur sa vraie page (/dashboard/<module>) ou la racine (legacy)
          const viewMatches =
            currentView === item.view ||
            (item.view === 'zones' && ZONES_GROUP_VIEWS.includes(currentView)) ||
            (item.view === 'messages' && currentView === 'billing');
          active =
            viewMatches &&
            (pathname === '/dashboard' || pathname.startsWith(path));
        } else if (path === '/dashboard') {
          active = pathname === '/dashboard' && currentView === 'dashboard';
        } else {
          active = pathname.startsWith(path);
        }

        return (
          <NavEntryLink
            key={item.href}
            item={item}
            active={active}
            onItemClick={onItemClick}
          />
        );
      })}
    </>
  );
}

/* ─── Admin tab link (active state driven by ?tab= URL param) ─── */
function AdminTabLink({
  tab,
  label,
  icon: Icon,
  onItemClick,
}: {
  tab: string;
  label: string;
  icon: React.ElementType;
  onItemClick?: () => void;
}) {
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const active = activeTab === tab;

  return (
    <Link
      href={`/dashboard/admin?tab=${tab}`}
      onClick={onItemClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200',
        active
          ? 'neon-nav-active'
          : 'text-[#c9bce4] hover:text-white hover:bg-[rgba(255,255,255,0.07)]'
      )}
    >
      <Icon
        className={cn(
          'h-4 w-4 shrink-0 transition-colors duration-200',
          active ? 'text-white' : 'text-[#9d8ec4]'
        )}
      />
      <span>{label}</span>
      {active && <ChevronRight className="ml-auto h-4 w-4 text-white/90" />}
    </Link>
  );
}

function SidebarNav({
  pathname,
  onItemClick,
  userRole,
}: {
  pathname: string;
  onItemClick?: () => void;
  userRole?: string;
}) {
  const currentView = useAppStore((s) => s.currentView);
  const showSettingsSubNav = pathname.startsWith('/dashboard/settings');

  /* ─── ADMIN MODE: /dashboard/admin shows ONLY admin navigation ───
     The superadmin area is fully separated from the client space. */
  if (pathname.startsWith('/dashboard/admin')) {
    if (userRole !== 'superadmin') {
      return (
        <nav className="flex flex-col gap-1 px-3" aria-label="Administration">
          <p className="px-3 pt-2 pb-1.5 text-[10px] font-bold tracking-[0.22em] text-white/30 uppercase select-none">
            Administration
          </p>
          <p className="px-3 py-2 text-xs text-white/40">
            Accès réservé aux superadministrateurs.
          </p>
        </nav>
      );
    }

    return (
      <nav className="flex flex-col gap-1 px-3" aria-label="Navigation administration">
        <p className="px-3 pt-2 pb-1.5 text-[10px] font-bold tracking-[0.22em] text-white/30 uppercase select-none">
          Superadmin
        </p>
        {ADMIN_TABS.map((item) => (
          <AdminTabLink
            key={item.tab}
            tab={item.tab}
            label={item.label}
            icon={item.icon}
            onItemClick={onItemClick}
          />
        ))}

        {/* Back to client space */}
        <div className="mt-4 pt-3 border-t border-white/[0.08]">
          <Link
            href="/dashboard"
            onClick={() => {
              useAppStore.getState().setView('dashboard');
              onItemClick?.();
            }}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#c9bce4] hover:text-white hover:bg-[rgba(255,255,255,0.07)] transition-all duration-200"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 text-[#9d8ec4]" />
            <span>Espace client</span>
          </Link>
        </div>
      </nav>
    );
  }

  return (
    <nav className="flex flex-col gap-1 px-3" aria-label="Navigation principale">
      <NavSection
        title="Navigation"
        items={NAV_MAIN}
        pathname={pathname}
        currentView={currentView}
        onItemClick={onItemClick}
      />

      {/* ─── Modules de la maison ─── */}
      <NavSection
        title="Modules de la maison"
        items={NAV_MODULES}
        pathname={pathname}
        currentView={currentView}
        onItemClick={onItemClick}
      />

      {/* ─── Compte & maison ─── */}
      <NavSection
        title="Compte"
        items={NAV_ACCOUNT}
        pathname={pathname}
        currentView={currentView}
        onItemClick={onItemClick}
      />

      {/* Settings sub-navigation */}
      {showSettingsSubNav && (
        <div className="ml-8 mt-1 flex flex-col gap-0.5 border-l-2 border-white/10 pl-3">
          {SETTINGS_SUB_ITEMS.map((sub) => {
            const subActive = pathname === sub.href;
            return (
              <Link
                key={sub.href}
                href={sub.href}
                onClick={onItemClick}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150',
                  subActive
                    ? 'text-[#00e5d0] bg-[#00e5d0]/10'
                    : 'text-[#c9bce4]/70 hover:text-[#00e5d0] hover:bg-[rgba(255,255,255,0.05)]'
                )}
              >
                {sub.label}
              </Link>
            );
          })}
        </div>
      )}

      {/* Admin — only for superadmin */}
      {userRole === 'superadmin' && (
        <>
          <p className="px-3 pt-4 pb-1.5 text-[10px] font-bold tracking-[0.22em] text-white/30 uppercase select-none">
            Administration
          </p>
          <Link
            href="/dashboard/admin"
            onClick={onItemClick}
            className={cn(
              'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200',
              isActive(pathname, '/dashboard/admin')
                ? 'neon-nav-active'
                : 'text-[#c9bce4] hover:text-white hover:bg-[rgba(255,255,255,0.07)]'
            )}
          >
            <Crown
              className={cn(
                'h-5 w-5 shrink-0',
                isActive(pathname, '/dashboard/admin') ? 'text-white' : 'text-[#fbbf24]'
              )}
            />
            <span>Superadmin</span>
          </Link>

          {/* Admin sub-navigation — shown when on admin page */}
          {isActive(pathname, '/dashboard/admin') && (
            <div className="ml-8 mt-1 flex flex-col gap-0.5 border-l-2 border-white/10 pl-3">
              {ADMIN_SUB_ITEMS.map((sub) => {
                const SubIcon = sub.icon;
                return (
                  <Link
                    key={sub.label}
                    href={`/dashboard/admin?tab=${sub.tab}`}
                    onClick={onItemClick}
                    className={cn(
                      'flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150',
                      'text-[#c9bce4]/70 hover:text-[#00e5d0] hover:bg-[rgba(255,255,255,0.05)]'
                    )}
                  >
                    <SubIcon className="h-3 w-3" />
                    {sub.label}
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </nav>
  );
}

/* ─── Sidebar Content (shared between desktop & mobile) ─── */
function SidebarContent({
  userName,
  userRole,
  userAvatar,
  householdName,
  pathname,
  onItemClick,
}: {
  userName: string;
  userRole?: string;
  userAvatar?: string | null;
  householdName: string;
  pathname: string;
  onItemClick?: () => void;
}) {
  const initials = getInitials(userName);

  return (
    <div className="flex flex-col h-full">
      {/* Néon multi-color accent line */}
      <div className="h-1 bg-gradient-to-r from-[#00e5d0] via-[#a855f7] to-[#ff6b4a]" />

      {/* Brand header — cyan glow comme le logo de la référence */}
      <div className="px-4 pt-5 pb-3 flex items-center gap-2.5">
        <div className="flex items-center justify-center h-9 w-9 rounded-xl bg-gradient-to-br from-[#00e5d0]/15 to-[#a855f7]/15 border border-[#00e5d0]/30">
          <Sparkles className="h-4 w-4 text-[#00e5d0] drop-shadow-[0_0_6px_rgba(0,229,208,0.7)]" />
        </div>
        <div>
          <h1 className="text-sm font-bold tracking-[0.18em] text-[#00e5d0] drop-shadow-[0_0_10px_rgba(0,229,208,0.45)]">
            MAELLIS
          </h1>
          <p className="text-[10px] text-white/40 tracking-widest uppercase">Maison Consciente</p>
        </div>
      </div>

      {/* User Profile Section */}
      <div className="px-4 py-3">
        <div className="flex items-center gap-3 rounded-xl bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.08)] px-3 py-2.5">
          <Avatar className="h-10 w-10 ring-2 ring-[#00e5d0]/30">
            {userAvatar && <AvatarImage src={userAvatar} alt={userName} />}
            <AvatarFallback className="bg-gradient-to-br from-[#00e5d0]/20 to-[#a855f7]/20 text-[#00e5d0] text-sm font-semibold">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white truncate">{userName}</p>
            <p className="text-xs text-[#00e5d0]/70 truncate">{userRole || householdName}</p>
          </div>
        </div>
      </div>

      {/* Household indicator */}
      <div className="px-4 pb-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[rgba(255,255,255,0.04)] border border-[rgba(255,255,255,0.07)]">
          <Home className="h-3.5 w-3.5 text-[#00e5d0]/70 shrink-0" />
          <span className="text-xs text-white/60 truncate">{householdName}</span>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-1 py-2 scrollbar-luxe">
        <SidebarNav pathname={pathname} onItemClick={onItemClick} userRole={userRole} />
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-[rgba(255,255,255,0.08)]">
        <p className="text-[10px] text-white/30 text-center">
          Maellis &copy; {new Date().getFullYear()}
        </p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   MAIN EXPORT: DashboardClientShell
   ═══════════════════════════════════════════════════════ */
export function DashboardClientShell({
  children,
  userName,
  userRole,
  userAvatar,
  householdName,
  initialTemplateSlug,
}: DashboardShellProps) {
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { setAuth, isAuthenticated } = useAuthStore();
  const currentView = useAppStore((s) => s.currentView);

  // Neon dashboard opens in dark mode by default (like the reference design),
  // unless the visitor already chose an explicit theme.
  useEffect(() => {
    try {
      if (!localStorage.getItem('theme')) {
        setTheme('dark');
      }
    } catch {
      // localStorage unavailable — keep current theme
    }
  }, []);

  // Propagate server-side auth data to client store on mount
  useEffect(() => {
    if (!isAuthenticated && userName && userRole) {
      setAuth({
        userId: '',  // Will be populated by /api/auth/me
        email: '',
        role: userRole as any,
        name: userName,
        avatar: userAvatar || null,
        householdId: null,
        householdName: householdName,
      } as any);
    }
  }, []); // Set server-side auth on mount

  const breadcrumbLabel = getBreadcrumbLabel(pathname, currentView);

  return (
    <TemplateProvider initialSlug={initialTemplateSlug}>
      <SessionSync />
      <div className="theme-neon flex h-screen overflow-hidden neon-bg transition-colors duration-200">
        {/* ─── Desktop Sidebar (hidden on mobile) ─── */}
        <aside
          className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 neon-sidebar border-r border-[#a855f7]/20 shadow-[2px_0_30px_rgba(0,0,0,0.35)] transition-colors duration-200 z-40"
        >
          <SidebarContent
            userName={userName}
            userRole={userRole}
            userAvatar={userAvatar}
            householdName={householdName}
            pathname={pathname}
          />
        </aside>

        {/* ─── Mobile Sidebar (Sheet) — trigger lives in the header ─── */}
        <div className="lg:hidden" />

        {/* ─── Main Area ─── */}
        <div className="flex-1 flex flex-col lg:pl-[260px] min-w-0">
          {/* ─── Top Header Bar ─── */}
          <header className="sticky top-0 z-30 flex items-center gap-3 h-16 px-4 sm:px-6 border-b border-border bg-background/70 backdrop-blur-xl transition-colors duration-200">
            {/* Mobile hamburger trigger (hidden lg+) — positioned in flow */}
            <div className="lg:hidden">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 rounded-full text-muted-foreground hover:bg-muted"
                    aria-label="Ouvrir la navigation"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="w-[280px] p-0 neon-sidebar border-r border-[#a855f7]/20 transition-colors duration-200"
                >
                  <SheetHeader className="sr-only">
                    <SheetTitle>Navigation</SheetTitle>
                  </SheetHeader>
                  <SidebarContent
                    userName={userName}
                    userRole={userRole}
                    userAvatar={userAvatar}
                    householdName={householdName}
                    pathname={pathname}
                    onItemClick={() => setMobileOpen(false)}
                  />
                </SheetContent>
              </Sheet>
            </div>

            {/* Néon search pill — dégradé violet avec bouton cyan */}
            <div className="relative flex-1 max-w-md ml-11 lg:ml-0">
              <div className="neon-search flex items-center rounded-full h-10 pl-4 pr-1.5 transition-all duration-300">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                <Input
                  type="search"
                  placeholder="Rechercher..."
                  aria-label="Rechercher"
                  className="flex-1 h-10 bg-transparent border-0 shadow-none text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-0 focus-visible:shadow-none px-2.5 rounded-full"
                />
                <button
                  type="button"
                  aria-label="Lancer la recherche"
                  className="flex items-center justify-center h-7 w-7 rounded-full bg-[#00e5d0]/15 text-[#00e5d0] hover:bg-[#00e5d0]/25 hover:shadow-[0_0_10px_rgba(0,229,208,0.4)] transition-all duration-200 shrink-0"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Right actions */}
            <div className="flex items-center gap-1">
              {/* Theme Toggle */}
              <ThemeToggle />

              {/* Messages — orange dot */}
              <Button
                variant="ghost"
                size="icon"
                className="relative h-9 w-9 rounded-full text-muted-foreground hover:text-[#ff6b4a] hover:bg-[#ff6b4a]/10 transition-colors"
                aria-label="Messages du foyer"
              >
                <MessageSquare className="h-4 w-4" />
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#ff6b4a] shadow-[0_0_6px_rgba(255,107,74,0.8)]" />
              </Button>

              {/* Notifications — pink dot */}
              <Button
                variant="ghost"
                size="icon"
                className="relative h-9 w-9 rounded-full text-muted-foreground hover:text-[#ff4f81] hover:bg-[#ff4f81]/10 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#ff4f81] shadow-[0_0_6px_rgba(255,79,129,0.8)]" />
              </Button>

              {/* Settings — green dot */}
              <Button
                variant="ghost"
                size="icon"
                asChild
                className="relative h-9 w-9 rounded-full text-muted-foreground hover:text-[#3ee6a0] hover:bg-[#3ee6a0]/10 transition-colors"
              >
                <Link href="/dashboard/settings" aria-label="Paramètres">
                  <Settings className="h-4 w-4" />
                  <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#3ee6a0] shadow-[0_0_6px_rgba(62,230,160,0.8)]" />
                </Link>
              </Button>

              {/* Separator */}
              <Separator orientation="vertical" className="mx-1 h-6 bg-border" />

              {/* User Avatar with green presence dot + dropdown menu (logout) */}
              <UserMenu userName={userName} userRole={userRole} userAvatar={userAvatar} />
            </div>
          </header>

          {/* ─── Content Area ─── */}
          <main className="flex-1 overflow-y-auto neon-bg transition-colors duration-200">
            <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
              {/* Breadcrumb — "DASHBOARD / ACCUEIL" comme la référence */}
              <nav
                aria-label="Fil d'Ariane"
                className="flex items-center gap-2 mb-5 text-[11px] font-bold tracking-[0.2em] uppercase"
              >
                <span className="text-[#ff6b4a]">Dashboard</span>
                <span className="text-muted-foreground/50 font-normal" aria-hidden="true">/</span>
                <span className="text-foreground">{breadcrumbLabel}</span>
              </nav>

              {children}
            </div>

            {/* Footer inside main content area */}
            <footer className="px-4 sm:px-6 lg:px-8 pb-8">
              <div className="max-w-7xl mx-auto mt-6 pt-4 border-t border-border">
                <p className="text-center text-xs text-muted-foreground">
                  Maellis — Maison Consciente &copy; {new Date().getFullYear()}
                  <span className="ml-2 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium tracking-wide text-cyan-400/90">
                    v{APP_VERSION}
                  </span>
                </p>
              </div>
            </footer>
          </main>
        </div>

        {/* ─── Assistant vocal Maellis — flottant, toutes les vues ─── */}
        {currentView !== 'display' && <FloatingMaellisAssistant />}
        {currentView !== 'display' && <VoiceMuteButton position="fixed" />}
        <VoiceAnnouncements />
      </div>
    </TemplateProvider>
  );
}
