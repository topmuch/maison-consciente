'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  Zap,
  MapPin,
  MessageSquare,
  ScanLine,
  Plus,
  Diamond,
  Clock,
  ArrowRight,
  Sparkles,
  CloudSun,
  Users,
  Send,
  Music,
  Droplets,
  Wind,
  Volume2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Lock,
  Heart,
  Utensils,
  BarChart3,
  ShoppingCart,
  Tablet,
  Youtube,
  Images,
  Radio,
  Newspaper,
  CalendarDays,
  Boxes,
  AlarmClock,
  CreditCard,
  Settings,
  LayoutGrid,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useAuthStore } from '@/store/auth-store';
import { useAppStore } from '@/store/app-store';
import { useAudio } from '@/contexts/AudioContext';
import { ParallaxCard } from '@/components/shared/parallax-card';
import { toast } from 'sonner';
import SafetyPanel from '@/components/home/safety-panel';
import WellnessPanel from '@/components/home/wellness-panel';
import GroceryList from '@/components/home/grocery-list';
import SecretVault from '@/components/home/secret-vault';
import AmbianceManager from '@/components/dashboard/ambiance-manager';

/* ═══════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════ */

interface ActivityItem {
  id: string;
  user: { name: string; avatar: string | null };
  zone: { name: string; icon: string; color: string };
  context: string;
  createdAt: string;
}

interface StatsData {
  totalInteractions: number;
  todayInteractions: number;
  zoneCount: number;
  activeZones?: number;
  recentActivity: ActivityItem[];
}

interface WallMessage {
  id: string;
  content: string;
  type: string;
  createdAt: string;
  sender: { id: string; name: string; email: string; avatar: string | null };
}

interface DashboardSuggestion {
  message: string;
  type: 'ritual' | 'reminder' | 'presence' | 'calm';
}

interface WeatherData {
  temp: number;
  condition: string;
  icon: string;
  humidity: number;
  windSpeed: number;
}

interface OverviewData {
  activeUsersCount: number;
  activeUsers: Array<{ id: string; name: string; email: string; role: string }>;
  recentMessages: WallMessage[];
  wallMessages: WallMessage[];
  weather: WeatherData | null;
  suggestion: DashboardSuggestion;
}

interface EnrichmentData {
  groceries: Array<{ id: string; name: string; isBought: boolean; category: string }>;
  rituals: Array<{ id: string; title: string; timeOfDay: string; isCompleted: boolean }>;
  moods: Array<{ id: string; mood: number; note: string | null; createdAt: string }>;
  contacts: Array<{ id: string; name: string; phone: string; type: string }>;
  maintenance: Array<{ id: string; title: string; dueDate: string; isDone: boolean; recurrence: string | null }>;
  timeFilter: string;
}

/* ═══════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════ */

function relativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const s = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (s < 60) return "à l'instant";
  const m = Math.floor(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h}h`;
  return `il y a ${Math.floor(h / 24)}j`;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bonjour';
  if (hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function parseContext(raw: string): string {
  try {
    const ctx = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (ctx.type === 'qr_scan') return 'Scan QR Code';
    if (ctx.note) return ctx.note;
    if (ctx.type) return ctx.type.replace(/_/g, ' ');
  } catch {
    // ignore
  }
  return '';
}

function getSenderInitial(msg: WallMessage): string {
  return getInitials(msg.sender?.name || '??');
}

/* ═══════════════════════════════════════════════════════
   ANIMATION VARIANTS
   ═══════════════════════════════════════════════════════ */

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.6,
      delay,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  }),
};

const scaleHover = {
  rest: { scale: 1 },
  hover: {
    scale: 1.01,
    transition: { duration: 0.35, ease: 'easeOut' },
  },
};

const messageVariant = {
  initial: { opacity: 0, x: -10 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 10 },
};

/* ═══════════════════════════════════════════════════════
   LUXURY TIPS DATA
   ═══════════════════════════════════════════════════════ */

const luxuryTips = [
  { emoji: '🛒', title: 'Rangement cuisine', desc: "Pensez à vérifier et ranger votre réfrigérateur chaque semaine pour une fraîcheur optimale." },
  { emoji: '💧', title: 'Hydratation', desc: "Gardez une bouteille d'eau dans chaque pièce principale de votre maison." },
  { emoji: '🌿', title: "Qualité de l'air", desc: "Aérez votre intérieur 10 minutes par jour, même en hiver, pour renouveler l'air." },
  { emoji: '💡', title: 'Éclairage', desc: "Utilisez des variateurs pour adapter la lumière au moment de journée et à l'ambiance." },
  { emoji: '🔒', title: 'Sécurité', desc: "Vérifiez régulièrement l'état des serrures et des détecteurs de fumée." },
  { emoji: '📱', title: 'QR Codes', desc: "Scannez les QR codes de vos zones pour recevoir des suggestions personnalisées." },
];

/* ═══════════════════════════════════════════════════════
   LOADING SKELETONS
   ═══════════════════════════════════════════════════════ */

function HeroSkeleton() {
  return (
    <div className="glass rounded-2xl p-8 relative overflow-hidden">
      <div className="flex items-center gap-4">
        <Skeleton className="h-14 w-14 rounded-2xl bg-muted" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-64 bg-muted" />
          <Skeleton className="h-4 w-96 max-w-full bg-muted" />
        </div>
      </div>
    </div>
  );
}

function StatCardSkeleton() {
  return (
    <div className="glass rounded-xl p-5 shadow-sm">
      <Skeleton className="h-11 w-11 rounded-xl bg-muted mb-4" />
      <Skeleton className="h-3.5 w-28 bg-muted mb-1.5" />
      <Skeleton className="h-9 w-16 bg-muted font-serif" />
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div className="glass rounded-xl overflow-hidden">
      <div className="p-5 pb-3 border-b border-border">
        <Skeleton className="h-5 w-40 bg-muted" />
      </div>
      <div className="p-5 space-y-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-start gap-3">
            <Skeleton className="h-2 w-2 rounded-full bg-[var(--accent-primary)]/30 shrink-0 mt-2" />
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center gap-2">
                <Skeleton className="h-7 w-7 rounded-full bg-muted" />
                <Skeleton className="h-4 w-32 bg-muted" />
              </div>
              <Skeleton className="h-3 w-48 bg-muted ml-9" />
            </div>
            <Skeleton className="h-3 w-14 bg-muted shrink-0 mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   WEATHER CARD
   ═══════════════════════════════════════════════════════ */

function WeatherRitualCard({
  weather,
  suggestion,
  activeUsersCount,
}: {
  weather: WeatherData | null;
  suggestion: DashboardSuggestion;
  activeUsersCount: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }}
      className="glass rounded-xl p-5 shadow-sm"
    >
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 bg-[var(--accent-primary)]/10 rounded-lg">
          <CloudSun className="text-[var(--accent-primary)] w-5 h-5" />
        </div>
        <h2 className="text-lg font-serif text-foreground">Rituel du Jour</h2>
      </div>

      {/* Weather */}
      {weather ? (
        <div className="flex items-center gap-4 mb-4">
          <span className="text-4xl">{weather.icon}</span>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-light text-foreground">
                {weather.temp}°C
              </span>
              <span className="text-sm text-muted-foreground">
                {weather.condition}
              </span>
            </div>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Droplets className="w-3 h-3" />
                {weather.humidity}%
              </span>
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Wind className="w-3 h-3" />
                {weather.windSpeed} km/h
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 mb-4 text-muted-foreground">
          <CloudSun className="w-4 h-4" />
          <span className="text-sm">Météo indisponible</span>
        </div>
      )}

      {/* Suggestion */}
      <div className="border-t border-border pt-3">
        <div className="bg-muted rounded-xl p-3">
          <div className="flex items-center gap-2 mb-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium">
              Conscience
            </span>
          </div>
          <p className="text-sm text-foreground/80 italic leading-relaxed">
            &ldquo;{suggestion.message}&rdquo;
          </p>
        </div>
      </div>

      {/* Active presence badge */}
      {activeUsersCount > 0 && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)]" />
          <span>
            {activeUsersCount} occupant{activeUsersCount > 1 ? 's' : ''} actif{activeUsersCount > 1 ? 's' : ''}
          </span>
        </div>
      )}
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   MESSAGES WALL
   ═══════════════════════════════════════════════════════ */

function MessagesWall({
  messages,
  onSend,
  sending,
}: {
  messages: WallMessage[];
  onSend: (content: string) => void;
  sending: boolean;
}) {
  const [newMsg, setNewMsg] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMsg.trim() || sending) return;
    onSend(newMsg.trim());
    setNewMsg('');
  };

  return (
    <div className="glass rounded-xl overflow-hidden shadow-sm">
      {/* Header */}
      <div className="p-5 pb-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]" />
          <h2 className="text-lg font-serif font-semibold tracking-tight">
            Messages du Foyer
          </h2>
        </div>
        {messages.length > 0 && (
          <span className="text-[10px] text-muted-foreground/70 font-mono">
            {messages.length} message{messages.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Messages list */}
      <div ref={scrollRef} className="max-h-64 overflow-y-auto scrollbar-luxe">
        <div className="p-4 space-y-2.5">
          {messages.length > 0 ? (
            messages.map((msg, i) => (
              <motion.div
                key={msg.id}
                variants={messageVariant}
                initial="initial"
                animate="animate"
                transition={{ delay: i * 0.05, duration: 0.35 }}
                className="bg-muted rounded-xl p-3 border-l-2 border-[var(--accent-primary)]/40 hover:border-[var(--accent-primary)]/70 transition-colors duration-300"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <Avatar className="h-6 w-6 ring-1 ring-border">
                    <AvatarFallback className="text-[9px] font-medium bg-muted text-muted-foreground">
                      {getSenderInitial(msg)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs font-medium text-foreground/80">
                    {msg.sender?.name || 'Anonyme'}
                  </span>
                  <span className="text-[10px] text-muted-foreground/50 font-mono ml-auto">
                    {relativeTime(msg.createdAt)}
                  </span>
                </div>
                <p className="text-sm text-foreground/70 leading-relaxed">
                  {msg.content}
                </p>
              </motion.div>
            ))
          ) : (
            <div className="py-8 text-center">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-[var(--accent-primary)]/[0.06] border border-[var(--accent-primary)]/10 mb-3">
                <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]/50" />
              </div>
              <p className="text-sm text-muted-foreground italic">
                Aucun message. La maison est silencieuse.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Input */}
      <div className="p-4 border-t border-border">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            value={newMsg}
            onChange={(e) => setNewMsg(e.target.value)}
            placeholder="Laisser une note..."
            className="flex-1 bg-muted border border-border rounded-xl px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-[var(--accent-primary)]/30 transition-colors duration-300"
            disabled={sending}
          />
          <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
            <Button
              type="submit"
              disabled={!newMsg.trim() || sending}
              className="bg-gradient-gold text-[#04201c] font-semibold rounded-xl px-4 py-2.5 shadow-lg shadow-[oklch(0.82_0.13_190/15%)] hover:shadow-[oklch(0.82_0.13_190/30%)] transition-shadow duration-500 disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px] min-w-[44px] flex items-center justify-center"
              size="sm"
              aria-label="Envoyer le message"
            >
              {sending ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          </motion.div>
        </form>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   AMBIANCE BUTTON
   ═══════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════
   MODULES DE LA MAISON — grille inspirée de la démo
   Chaque tuile ouvre le module correspondant.
   ═══════════════════════════════════════════════════════ */

type ModuleTile = {
  key: string;
  label: string;
  sub: string;
  icon: React.ElementType;
  accent: string;
  kind: 'view' | 'scroll' | 'audio';
  target?: string;
};

const MODULE_TILES: ModuleTile[] = [
  { key: 'messages', label: 'Mur Familial', sub: 'Messages du foyer', icon: MessageSquare, accent: '#38bdf8', kind: 'view', target: 'messages' },
  { key: 'vault', label: 'Coffre-fort', sub: 'Codes & documents', icon: Lock, accent: '#fbbf24', kind: 'scroll', target: 'module-coffre-fort' },
  { key: 'wellness', label: 'Bien-être', sub: 'Rituels & humeur', icon: Heart, accent: '#fb7185', kind: 'scroll', target: 'module-bien-etre' },
  { key: 'audio', label: 'Ambiances', sub: 'Sons & vidéo', icon: Music, accent: '#a855f7', kind: 'scroll', target: 'module-audio' },
  { key: 'recipes', label: 'Recettes', sub: 'Suggestions du jour', icon: Utensils, accent: '#ff6b4a', kind: 'view', target: 'recipes' },
  { key: 'scan', label: 'Scanner', sub: 'QR codes & produits', icon: ScanLine, accent: '#2dd4bf', kind: 'view', target: 'scan' },
  { key: 'zones', label: 'Zones & QR', sub: 'Pièces connectées', icon: MapPin, accent: '#3ee6a0', kind: 'view', target: 'zones' },
  { key: 'youtube', label: 'YouTube', sub: 'Vidéos & musiques', icon: Youtube, accent: '#ff4e45', kind: 'view', target: 'youtube' },
  { key: 'photos', label: 'Photos', sub: 'Album de la famille', icon: Images, accent: '#f472b6', kind: 'view', target: 'media' },
  { key: 'radio', label: 'Radio', sub: 'Radios en direct', icon: Radio, accent: '#f59e0b', kind: 'view', target: 'radio' },
  { key: 'infos', label: 'Infos', sub: 'Actu, météo, horoscope', icon: Newspaper, accent: '#38bdf8', kind: 'view', target: 'infos' },
  { key: 'agenda', label: 'Agenda', sub: 'Événements & anniversaires', icon: CalendarDays, accent: '#3ee6a0', kind: 'view', target: 'agenda' },
  { key: 'stock', label: 'Stock maison', sub: 'Alertes épuisement', icon: Boxes, accent: '#a855f7', kind: 'view', target: 'stock' },
  { key: 'reminders', label: 'Rappels', sub: 'Annonces vocales programmées', icon: AlarmClock, accent: '#fbbf24', kind: 'view', target: 'reminders' },
  { key: 'analytics', label: 'Analytics', sub: 'Statistiques', icon: BarChart3, accent: '#8b5cf6', kind: 'view', target: 'interactions' },
  { key: 'shop', label: 'Smart Shop', sub: 'Courses intelligentes', icon: ShoppingCart, accent: '#f97316', kind: 'view', target: 'smart-shop' },
  { key: 'display', label: 'Tablette', sub: 'Mode affichage', icon: Tablet, accent: '#38bdf8', kind: 'view', target: 'display' },
  { key: 'pricing', label: 'Abonnement', sub: 'Facturation', icon: CreditCard, accent: '#3ee6a0', kind: 'view', target: 'pricing' },
  { key: 'settings', label: 'Paramètres', sub: 'Préférences', icon: Settings, accent: '#c9bce4', kind: 'view', target: 'settings' },
];

function ModuleGrid({ unreadMessages }: { unreadMessages: number }) {
  const setView = useAppStore((s) => s.setView);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, []);

  const flashHighlight = (key: string) => {
    setHighlighted(key);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlighted(null), 1800);
  };

  const handleTile = (tile: ModuleTile) => {
    if (tile.kind === 'view' && tile.target) {
      setView(tile.target as never);
      return;
    }
    if (tile.kind === 'scroll' && tile.target) {
      const el = document.getElementById(tile.target);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        flashHighlight(tile.key);
      }
      return;
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3 px-1">
        <h2 className="text-lg font-serif font-semibold tracking-tight flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-[var(--accent-primary)]" />
          Modules de la maison
        </h2>
        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--accent-primary)]/60">
          {MODULE_TILES.length} modules actifs
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {MODULE_TILES.map((tile, i) => {
          const Icon = tile.icon;
          const isHighlighted = tile.kind === 'scroll' && highlighted === tile.key;
          return (
            <motion.button
              key={tile.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.4, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => handleTile(tile)}
              aria-label={`Ouvrir le module ${tile.label}`}
              className={`
                relative glass rounded-2xl p-4 flex flex-col items-center text-center gap-2.5
                cursor-pointer transition-all duration-300 group
                ${isHighlighted ? 'ring-2 ring-[var(--accent-primary)] shadow-[0_0_24px_var(--accent-primary-glow)]' : ''}
                hover:bg-[var(--accent-primary)]/[0.05]
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/50
              `}
            >
              {/* unread badge — Mur Familial */}
              {tile.key === 'messages' && unreadMessages > 0 && (
                <span className="absolute top-2 right-2 h-5 min-w-[20px] px-1.5 rounded-full bg-[#ff6b4a] text-white text-[10px] font-bold flex items-center justify-center shadow-[0_0_10px_rgba(255,107,74,0.6)]">
                  {unreadMessages > 99 ? '99+' : unreadMessages}
                </span>
              )}
              <span
                className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110"
                style={{
                  background: `${tile.accent}1f`,
                  boxShadow: `inset 0 0 0 1px ${tile.accent}2e`,
                }}
              >
                <Icon className="w-5 h-5" style={{ color: tile.accent }} />
              </span>
              <span className="text-sm font-semibold text-foreground leading-tight">
                {tile.label}
              </span>
              <span className="text-[11px] text-muted-foreground leading-tight">
                {tile.sub}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

function AmbianceButton() {
  const { fadePlay, fadePause, isPlaying, currentTrack } = useAudio();

  const triggerAmbiance = () => {
    if (isPlaying) {
      fadePause();
      toast.info('Ambiance arrêtée');
    } else {
      fadePlay({
        id: 'ambient-rain',
        title: 'Pluie Douce 🌧️',
        category: 'Nature',
        url: '/audio/rain.mp3',
      });
      toast.success('Ambiance activée');
    }
  };

  return (
    <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.25 }}>
      <button
        onClick={triggerAmbiance}
        className={`
          relative w-full rounded-xl p-4 flex flex-col items-center justify-center gap-2
          transition-all duration-500 group cursor-pointer
          ${
            isPlaying
              ? 'bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-primary-dark)]/10 border border-[var(--accent-primary)]/30 shadow-[0_0_20px_var(--accent-primary-glow)]'
              : 'bg-muted/30 border border-border hover:bg-[var(--accent-primary)]/[0.06] hover:border-[var(--accent-primary)]/20'
          }
        `}
      >
        <div className="relative">
          <Music className={`w-6 h-6 transition-colors duration-300 ${isPlaying ? 'text-[var(--accent-primary)]' : 'text-muted-foreground group-hover:text-[var(--accent-primary)]'}`} />
          {isPlaying && (
            <motion.div
              className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[var(--accent-primary)]"
              animate={{ scale: [1, 1.3, 1] }}
              transition={{ repeat: Infinity, duration: 1.5 }}
            />
          )}
        </div>
        <span className={`text-sm font-medium transition-colors duration-300 ${isPlaying ? 'text-[var(--accent-primary)]' : 'text-muted-foreground'}`}>
          {isPlaying ? (currentTrack?.title || 'En lecture') : 'Lancer Ambiance'}
        </span>
        {isPlaying && (
          <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]/60" />
        )}
      </button>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   PRESENCE CARD
   ═══════════════════════════════════════════════════════ */

function PresenceCard({
  count,
  users,
}: {
  count: number;
  users: Array<{ id: string; name: string; email: string }>;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05, duration: 0.6, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }}
      className="glass rounded-xl p-5 shadow-sm group hover:shadow-[0_0_20px_oklch(0.82_0.13_190/8%)] transition-shadow duration-500"
    >
      <div className="flex items-center gap-3 mb-3">
        <div className="p-2 bg-[var(--accent-primary)]/10 rounded-lg">
          <Users className="text-[var(--accent-primary)] w-5 h-5" />
        </div>
        <h2 className="text-lg font-serif text-foreground">Présence Active</h2>
      </div>
      <div className="text-4xl font-light text-foreground mb-1">{count}</div>
      <p className="text-xs text-muted-foreground">
        occupant{count > 1 ? 's' : ''} détecté{count > 1 ? 's' : ''}
      </p>

      {/* Active user avatars */}
      {users.length > 0 && (
        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border">
          {users.slice(0, 4).map((u, i) => (
            <div key={u.id} className="relative" style={{ zIndex: 10 - i }}>
              <Avatar className="h-7 w-7 ring-2 ring-background">
                <AvatarFallback className="text-[9px] font-medium bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]">
                  {getInitials(u.name || u.email)}
                </AvatarFallback>
              </Avatar>
            </div>
          ))}
          {users.length > 4 && (
            <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center text-[9px] text-muted-foreground">
              +{users.length - 4}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   RADIAL STAT CARD — anneau néon (style de la référence)
   ═══════════════════════════════════════════════════════ */

function RadialStatCard({
  label,
  value,
  progress,
  gradientId,
  gradientFrom,
  gradientTo,
  delay,
}: {
  label: string;
  value: number;
  progress: number;
  gradientId: string;
  gradientFrom: string;
  gradientTo: string;
  delay: number;
}) {
  const size = 92;
  const stroke = 7;
  const r = (size - stroke) / 2 - 3;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.min(Math.max(progress, 0.06), 1);

  return (
    <motion.div custom={delay} variants={fadeUp} initial="hidden" animate="visible">
      <ParallaxCard intensity={0.2}>
        <motion.div
          variants={scaleHover as any}
          initial="rest"
          whileHover="hover"
          className="group neon-card p-5 flex flex-col items-center justify-start"
        >
          <div className="relative" style={{ width: size, height: size }}>
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="-rotate-90"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={gradientFrom} />
                  <stop offset="100%" stopColor={gradientTo} />
                </linearGradient>
              </defs>
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                strokeWidth={stroke}
                className="neon-ring-track"
              />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={`${circumference * clamped} ${circumference}`}
                style={{ filter: `drop-shadow(0 0 5px ${gradientTo}66)` }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-lg font-bold text-foreground tabular-nums tracking-tight">
                {value.toLocaleString('fr-FR')}
              </span>
            </div>
          </div>
          <p className="neon-widget-title mt-3.5 text-center leading-relaxed">{label}</p>
        </motion.div>
      </ParallaxCard>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   WEEKLY ACTIVITY CHART — courbe d'aire néon (7 jours)
   ═══════════════════════════════════════════════════════ */

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function WeeklyActivityChart({
  activities,
}: {
  activities: Array<{ createdAt: string }>;
}) {
  const days = useMemo(() => {
    const dayLabels = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    const buckets: Array<{ label: string; count: number; dayStart: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      buckets.push({ label: dayLabels[d.getDay()], count: 0, dayStart: d.getTime() });
    }
    for (const a of activities) {
      if (!a?.createdAt) continue;
      const t = new Date(a.createdAt);
      t.setHours(0, 0, 0, 0);
      const idx = buckets.findIndex((b) => b.dayStart === t.getTime());
      if (idx >= 0) buckets[idx].count += 1;
    }
    return buckets;
  }, [activities]);

  const W = 560;
  const H = 210;
  const PAD_L = 38;
  const PAD_R = 18;
  const PAD_T = 22;
  const PAD_B = 32;
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((acc, d) => acc + d.count, 0);
  const peakIndex = days.findIndex((d) => d.count === max);

  const points = days.map((d, i) => ({
    x: PAD_L + (i * (W - PAD_L - PAD_R)) / Math.max(1, days.length - 1),
    y: PAD_T + (1 - d.count / max) * (H - PAD_T - PAD_B),
  }));

  const linePath = buildSmoothPath(points);
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${H - PAD_B} L ${points[0].x.toFixed(1)} ${H - PAD_B} Z`
      : '';
  const yTicks = [0, 1, 2, 3].map((i) => Math.round((max * (3 - i)) / 3));

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }}
      className="neon-card p-5 h-full flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <p className="neon-widget-title">Activité — 7 jours</p>
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Total</span>
          <span className="text-sm font-bold text-foreground tabular-nums">
            {total.toLocaleString('fr-FR')}
          </span>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-center">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto"
          role="img"
          aria-label="Courbe d'activité des 7 derniers jours"
        >
          <defs>
            <linearGradient id="neon-area-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a855f7" stopOpacity="0.32" />
              <stop offset="60%" stopColor="#ff4f81" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#ff4f81" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Grille horizontale */}
          {yTicks.map((tick, i) => {
            const y = PAD_T + (1 - tick / max) * (H - PAD_T - PAD_B);
            return (
              <g key={i}>
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-foreground/10"
                  strokeDasharray="3 5"
                  strokeWidth="1"
                />
                <text
                  x={PAD_L - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="9"
                  fill="currentColor"
                  className="text-muted-foreground/70"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Marqueur vertical du pic — comme "Data 02" de la référence */}
          {peakIndex >= 0 && points[peakIndex] && (
            <line
              x1={points[peakIndex].x}
              x2={points[peakIndex].x}
              y1={PAD_T - 8}
              y2={H - PAD_B}
              stroke="#00e5d0"
              strokeWidth="1.2"
              strokeDasharray="4 4"
              opacity="0.65"
            />
          )}

          {/* Aire + courbe cyan */}
          {areaPath && <path d={areaPath} fill="url(#neon-area-fill)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#00e5d0"
              strokeWidth="2.4"
              strokeLinecap="round"
              style={{ filter: 'drop-shadow(0 0 6px rgba(0,229,208,0.5))' }}
            />
          )}

          {/* Points */}
          {points.map((p, i) => (
            <circle
              key={`p${i}`}
              cx={p.x}
              cy={p.y}
              r={i === peakIndex ? 4.5 : 3}
              fill={i === peakIndex ? '#00e5d0' : '#f2ecff'}
              stroke="#00e5d0"
              strokeWidth="1.6"
            />
          ))}

          {/* Labels des jours */}
          {points.map((p, i) => (
            <text
              key={`l${i}`}
              x={p.x}
              y={H - 10}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight={i === peakIndex ? 700 : 400}
              fill="currentColor"
              className={i === peakIndex ? 'text-[#00e5d0]' : 'text-muted-foreground/60'}
            >
              {days[i].label}
            </text>
          ))}
        </svg>
      </div>

      {/* Légende du pic */}
      {peakIndex >= 0 && max > 0 && (
        <div className="flex items-center gap-2 mt-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[#00e5d0] shadow-[0_0_6px_rgba(0,229,208,0.8)]" />
          <p className="text-xs text-muted-foreground">
            Pic à{' '}
            <span className="text-foreground font-semibold">{days[peakIndex]?.label}</span> ·{' '}
            {max} interaction{max > 1 ? 's' : ''}
          </p>
        </div>
      )}
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   NEON CALENDAR — calendrier mensuel (style de la référence)
   ═══════════════════════════════════════════════════════ */

const DAY_HEADERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function NeonCalendar() {
  const [view, setView] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const monthLabel = new Date(view.year, view.month, 1).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
    // Lundi = 0 ... Dimanche = 6
    const offset = (first.getDay() + 6) % 7;
    const cells: Array<{ day: number; date: Date } | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, date: new Date(view.year, view.month, d) });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [view]);

  const today = new Date();

  const shiftMonth = (delta: number) => {
    setView((v) => {
      const m = v.month + delta;
      return { year: v.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] }}
      className="neon-card p-5 h-full flex flex-col"
    >
      {/* Header — mois en cyan avec flèches, comme la référence */}
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Mois précédent"
          className="flex items-center justify-center h-7 w-7 rounded-full text-[#00e5d0] hover:bg-[#00e5d0]/10 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="text-sm font-bold tracking-[0.14em] uppercase text-[#00e5d0] drop-shadow-[0_0_8px_rgba(0,229,208,0.4)]">
          {monthLabel}
        </p>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Mois suivant"
          className="flex items-center justify-center h-7 w-7 rounded-full text-[#00e5d0] hover:bg-[#00e5d0]/10 transition-colors"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Grille du calendrier — weekends en orange comme la référence */}
      <div className="grid grid-cols-7 gap-y-1.5 text-center" role="grid" aria-label={`Calendrier ${monthLabel}`}>
        {DAY_HEADERS.map((d, i) => (
          <span
            key={`h${i}`}
            className={`text-[10px] font-bold uppercase pb-1 ${
              i >= 5 ? 'text-[#ff6b4a]' : 'text-muted-foreground/60'
            }`}
          >
            {d}
          </span>
        ))}
        {cells.map((cell, i) => {
          if (!cell) return <span key={`e${i}`} aria-hidden="true" />;
          const weekend = i % 7 >= 5;
          const isToday = cell.date.toDateString() === today.toDateString();
          return (
            <span
              key={`d${i}`}
              className={`mx-auto flex items-center justify-center h-7 w-7 rounded-full text-xs tabular-nums transition-colors duration-200 ${
                isToday
                  ? 'bg-[#00e5d0]/15 text-[#00e5d0] ring-1 ring-[#00e5d0] font-bold shadow-[0_0_10px_rgba(0,229,208,0.4)]'
                  : weekend
                    ? 'text-[#ff6b4a]'
                    : 'text-foreground/75'
              }`}
              aria-current={isToday ? 'date' : undefined}
            >
              {cell.day}
            </span>
          );
        })}
      </div>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   MAIN DASHBOARD
   ═══════════════════════════════════════════════════════ */

export function Dashboard() {
  const { userName, user } = useAuthStore();
  const { setView } = useAppStore();
  const [stats, setStats] = useState<StatsData | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [lastSync, setLastSync] = useState<string>('');
  const [enrichment, setEnrichment] = useState<EnrichmentData | null>(null);
  const markReadDoneRef = useRef(false);
  const [showOnboardingBanner, setShowOnboardingBanner] = useState(false);

  /* ── Bannière « Configuration guidée » — visible tant que l'onboarding
     n'a ni été complété ni explicitement repoussé par l'utilisateur ── */
  useEffect(() => {
    const role = user?.role;
    if (role !== 'owner' && role !== 'superadmin') return;
    try {
      const flag = window.localStorage.getItem('maellis-onboarding');
      if (flag !== 'skipped' && flag !== 'done') setShowOnboardingBanner(true);
    } catch {
      // localStorage indisponible → pas de bannière
    }
  }, [user]);

  /* ── Fetch stats data ── */
  const fetchStats = useCallback(async () => {
    try {
      const [statsRes, msgsRes] = await Promise.all([
        fetch('/api/stats'),
        fetch('/api/messages?limit=100'),
      ]);
      if (statsRes.ok) {
        const data = await statsRes.json();
        setStats(data.stats || data);
      }
      if (msgsRes.ok) {
        const data = await msgsRes.json();
        const msgs = data.messages || [];
        setUnreadMessages(msgs.filter((m: { isRead: boolean }) => !m.isRead).length);
      }
    } catch {
      // silently fail
    }
  }, []);

  /* ── Fetch enrichment data (groceries, rituals, moods, etc.) ── */
  const fetchEnrichment = useCallback(async () => {
    try {
      const res = await fetch('/api/enrichment');
      if (res.ok) {
        const data = await res.json();
        setEnrichment(data.data);
      }
    } catch {
      // silently fail
    }
  }, []);

  /* ── Fetch overview (weather, presence, messages wall) ── */
  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (res.ok) {
        const data = await res.json();
        setOverview(data.overview);
        setLastSync(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      }
    } catch {
      // silently fail
    }
  }, []);

  /* ── Initial load ── */
  const fetchAll = useCallback(async () => {
    await Promise.all([fetchStats(), fetchOverview(), fetchEnrichment()]);
    setLoading(false);
  }, [fetchStats, fetchOverview, fetchEnrichment]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  /* ── Polling every 15 seconds ── */
  useEffect(() => {
    const interval = setInterval(() => {
      fetchOverview();
      fetchEnrichment();
    }, 15000);
    return () => clearInterval(interval);
  }, [fetchOverview, fetchEnrichment]);

  /* ── Mark messages as read on first load ── */
  useEffect(() => {
    if (overview?.recentMessages && overview.recentMessages.length > 0 && !markReadDoneRef.current) {
      markReadDoneRef.current = true;
      fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark-read' }),
      }).catch(() => {});
    }
  }, [overview?.recentMessages]);

  /* ── Send message ── */
  const handleSendMessage = useCallback(
    async (content: string) => {
      setSending(true);
      try {
        const res = await fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content, type: 'note' }),
        });
        if (res.ok) {
          toast.success('Message envoyé');
          fetchOverview();
        } else {
          toast.error("Erreur lors de l'envoi");
        }
      } catch {
        toast.error("Erreur réseau");
      } finally {
        setSending(false);
      }
    },
    [fetchOverview]
  );

  /* ─── Stat cards néon — anneaux radiaux comme la référence ─── */
  const statCards = [
    {
      label: 'Interactions totales',
      value: stats?.totalInteractions ?? 0,
      target: 600,
      gradientId: 'neon-ring-cyan',
      gradientFrom: '#38bdf8',
      gradientTo: '#00e5d0',
    },
    {
      label: "Aujourd'hui",
      value: stats?.todayInteractions ?? 0,
      target: 40,
      gradientId: 'neon-ring-orange',
      gradientFrom: '#fbbf24',
      gradientTo: '#ff6b4a',
    },
    {
      label: 'Zones actives',
      value: stats?.zoneCount ?? stats?.activeZones ?? 0,
      target: 8,
      gradientId: 'neon-ring-green',
      gradientFrom: '#2dd4bf',
      gradientTo: '#3ee6a0',
    },
    {
      label: 'Messages non lus',
      value: unreadMessages,
      target: 20,
      gradientId: 'neon-ring-pink',
      gradientFrom: '#a855f7',
      gradientTo: '#ff4f81',
    },
  ];

  /* ─── Section delay calculation (80ms stagger) ─── */
  const delays = [0, 0.08, 0.16, 0.24, 0.32, 0.40, 0.48, 0.56, 0.64];

  return (
    <div className="space-y-6">
      {/* ═══ WELCOME HERO ═══ */}
      <motion.div custom={delays[0]} variants={fadeUp} initial="hidden" animate="visible">
        <div className="relative glass rounded-2xl p-6 md:p-8 shadow-sm overflow-hidden">
          <div className="absolute inset-0 rounded-2xl opacity-40 pointer-events-none">
            <div
              className="absolute inset-0 rounded-2xl"
              style={{
                background: 'linear-gradient(135deg, rgba(168,85,247,0.16) 0%, transparent 40%, transparent 60%, rgba(0,229,208,0.10) 100%)',
                backgroundSize: '200% 200%',
                animation: 'gradient-shift 8s ease infinite',
              }}
            />
          </div>
          <div className="absolute top-0 left-[10%] right-[10%] h-px bg-gradient-to-r from-transparent via-[var(--accent-primary)]/40 to-transparent" />

          <div className="relative z-10 flex items-center gap-5">
            <div className="hidden sm:flex items-center justify-center h-14 w-14 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-primary-dark)]/10 border border-[var(--accent-primary)]/20 shrink-0 glow-gold">
              <Diamond className="w-7 h-7 text-[var(--accent-primary)]" />
            </div>

            <div className="flex-1 min-w-0">
              <h1 className="text-2xl md:text-3xl font-serif tracking-tight">
                <span className="text-gradient-gold">
                  {getGreeting()}, {userName || 'Utilisateur'}
                </span>
              </h1>
              <p className="text-sm md:text-base text-muted-foreground mt-1.5 leading-relaxed">
                Bienvenue dans votre espace Maison Consciente. Voici un aperçu de votre activité.
              </p>
              {lastSync && (
                <p className="text-[10px] text-muted-foreground/50 mt-1 font-mono">
                  Conscience active • Dernière sync: {lastSync}
                </p>
              )}
            </div>

            <div className="hidden md:block shrink-0">
              <div className="relative w-20 h-20">
                <div className="absolute inset-0 rounded-full bg-[var(--accent-primary)]/[0.04] border border-[var(--accent-primary)]/10" />
                <div className="absolute inset-2 rounded-full bg-[var(--accent-primary)]/[0.03] border border-[var(--accent-primary)]/[0.07]" />
                <div className="absolute inset-4 rounded-full bg-[var(--accent-primary)]/[0.04] flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-[var(--accent-primary)]/60" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ═══ CONFIGURATION GUIDÉE — accès toujours retrouvable ═══ */}
      {showOnboardingBanner && (
        <motion.div custom={0} variants={fadeUp} initial="hidden" animate="visible" className="mb-6">
          <div className="rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/[0.06] p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center justify-center h-11 w-11 rounded-xl bg-[var(--accent-primary)]/15 shrink-0">
              <Sparkles className="h-5 w-5 text-[var(--accent-primary)]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#e2e8f0]">
                Configurez vos pièces & vos QR codes en 2 minutes
              </p>
              <p className="text-xs text-[#64748b] mt-1 leading-relaxed">
                L&apos;assistant guidé crée vos zones, génère les QR codes à coller au mur et
                prépare la page que verront vos invités au scan.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                onClick={() => setView('onboarding')}
                className="bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_16px_var(--accent-primary-glow)] transition-all"
              >
                <Sparkles className="h-4 w-4 mr-2" />
                Lancer la configuration
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowOnboardingBanner(false);
                  try {
                    window.localStorage.setItem('maellis-onboarding', 'skipped');
                  } catch {
                    // ignore
                  }
                }}
                className="text-[#64748b] hover:text-[#e2e8f0] hover:bg-white/[0.04]"
              >
                Plus tard
              </Button>
            </div>
          </div>
        </motion.div>
      )}

      {/* ═══ MODULES DE LA MAISON (grille comme la démo) ═══ */}
      <ModuleGrid unreadMessages={unreadMessages} />

      {/* ═══ QUICK ACTIONS ═══ */}
      <motion.div custom={delays[2]} variants={fadeUp} initial="hidden" animate="visible">
        <div className="grid grid-cols-2 gap-3">
          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.25 }}>
            <Button
              onClick={() => setView('scan')}
              className="w-full bg-gradient-gold text-[#04201c] font-semibold rounded-xl h-12 px-6 text-sm tracking-wide shadow-lg shadow-[oklch(0.82_0.13_190/15%)] hover:shadow-[oklch(0.82_0.13_190/30%)] transition-shadow duration-500"
            >
              <ScanLine className="w-4 h-4 mr-2.5" />
              Scanner un QR Code
            </Button>
          </motion.div>

          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.25 }}>
            <Button
              variant="outline"
              onClick={() => setView('zones')}
              className="w-full rounded-xl h-12 px-6 text-sm tracking-wide border-[var(--accent-primary)]/25 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/[0.08] hover:border-[var(--accent-primary)]/40 hover:text-[var(--accent-primary-light)] transition-all duration-300 bg-transparent"
            >
              <Plus className="w-4 h-4 mr-2.5" />
              Gérer les Zones
            </Button>
          </motion.div>
        </div>
      </motion.div>

      {/* ═══ AMBIANCE + NEW NOTE ACTIONS ═══ */}
      <div className="grid grid-cols-2 gap-3">
        <AmbianceButton />
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.25 }}>
          <button
            onClick={() => setView('messages')}
            className="w-full rounded-xl p-4 flex flex-col items-center justify-center gap-2 bg-muted/30 border border-border hover:bg-[var(--accent-primary)]/[0.06] hover:border-[var(--accent-primary)]/20 transition-all duration-300 group cursor-pointer"
          >
            <MessageSquare className="w-6 h-6 text-muted-foreground group-hover:text-[var(--accent-primary)] transition-colors duration-300" />
            <span className="text-sm font-medium text-muted-foreground group-hover:text-[var(--accent-primary)] transition-colors duration-300">
              Nouvelle Note
            </span>
          </button>
        </motion.div>
      </div>

      {/* ═══ TWO COLUMN LAYOUT: Activity + Messages Wall ═══ */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* ─── ACTIVITY FEED (Left) ─── */}
        {loading ? (
          <ActivitySkeleton />
        ) : (
          <motion.div custom={delays[3]} variants={fadeUp} initial="hidden" animate="visible">
            <div className="glass rounded-xl overflow-hidden shadow-sm">
              <div className="p-5 pb-4 border-b border-border flex items-center justify-between">
                <h2 className="text-lg font-serif font-semibold tracking-tight">
                  Activité Récente
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setView('interactions')}
                  className="text-[var(--accent-primary)]/70 hover:text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/[0.06] rounded-lg text-xs transition-colors duration-300"
                >
                  Tout voir
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </div>

              {stats?.recentActivity && stats.recentActivity.length > 0 ? (
                <ScrollArea className="max-h-96 overflow-y-auto scrollbar-luxe">
                  <div className="p-4">
                    {stats.recentActivity.slice(0, 10).map((activity, i) => {
                      const initials = getInitials(activity.user?.name || '??');
                      const contextStr = parseContext(activity.context);
                      const zoneColor = activity.zone?.color || 'var(--accent-primary)';

                      return (
                        <motion.div
                          key={activity.id || i}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: delays[3] + i * 0.06, duration: 0.4, ease: 'easeOut' }}
                          className="group/item flex items-start gap-3 px-3 py-3 rounded-lg hover:bg-muted/30 transition-colors duration-300 cursor-default"
                        >
                          <div className="flex flex-col items-center pt-2.5 shrink-0">
                            <div
                              className="h-2 w-2 rounded-full transition-shadow duration-500 group-hover/item:shadow-[0_0_8px_currentColor]"
                              style={{ backgroundColor: zoneColor, color: zoneColor }}
                            />
                            {i < stats.recentActivity.slice(0, 10).length - 1 && (
                              <div className="w-px flex-1 bg-muted mt-2" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <Avatar className="h-7 w-7 mt-0.5 shrink-0 ring-1 ring-border">
                                <AvatarFallback className="text-[10px] font-medium bg-muted text-muted-foreground">
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p className="text-sm leading-snug">
                                  <span className="font-medium text-foreground/90">{activity.user?.name || 'Utilisateur'}</span>
                                  {activity.zone?.name && (
                                    <>
                                      <span className="text-muted-foreground"> · </span>
                                      <span className="text-[var(--accent-primary)]/80 font-medium">{activity.zone.name}</span>
                                    </>
                                  )}
                                </p>
                                {contextStr && (
                                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{contextStr}</p>
                                )}
                              </div>
                            </div>
                            <span className="text-[10px] text-muted-foreground/70 whitespace-nowrap shrink-0 mt-1 font-mono tracking-wide">
                              {relativeTime(activity.createdAt)}
                            </span>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </ScrollArea>
              ) : (
                <div className="p-10 text-center">
                  <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-[var(--accent-primary)]/[0.06] border border-[var(--accent-primary)]/10 mb-4">
                    <Clock className="w-6 h-6 text-[var(--accent-primary)]/50" />
                  </div>
                  <p className="text-sm font-medium text-muted-foreground">Aucune activité récente</p>
                  <p className="text-xs text-muted-foreground/70 mt-1.5 max-w-[240px] mx-auto leading-relaxed">
                    Commencez par scanner un QR code pour voir votre activité apparaître ici.
                  </p>
                  <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} className="mt-5 inline-block">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setView('scan')}
                      className="rounded-lg text-xs border-[var(--accent-primary)]/20 text-[var(--accent-primary)]/70 hover:bg-[var(--accent-primary)]/[0.06] hover:border-[var(--accent-primary)]/30 hover:text-[var(--accent-primary)] transition-all duration-300 bg-transparent"
                    >
                      <ScanLine className="w-3.5 h-3.5 mr-2" />
                      Scanner maintenant
                    </Button>
                  </motion.div>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ─── MESSAGES WALL (Right) ─── */}
        {overview ? (
          <motion.div custom={delays[4]} variants={fadeUp} initial="hidden" animate="visible">
            <MessagesWall
              messages={overview.wallMessages}
              onSend={handleSendMessage}
              sending={sending}
            />
          </motion.div>
        ) : (
          <div className="glass rounded-xl overflow-hidden">
            <div className="p-5 border-b border-border">
              <Skeleton className="h-5 w-40 bg-muted" />
            </div>
            <div className="p-5 space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-24 bg-muted" />
                  <Skeleton className="h-3 w-full bg-muted" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ═══ STATS GRID — anneaux néon ═══ */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <StatCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((stat, i) => (
            <RadialStatCard
              key={stat.label}
              label={stat.label}
              value={stat.value}
              progress={Math.min(1, stat.value / stat.target)}
              gradientId={stat.gradientId}
              gradientFrom={stat.gradientFrom}
              gradientTo={stat.gradientTo}
              delay={delays[1] + i * 0.08}
            />
          ))}
        </div>
      )}

      {/* ═══ ACTIVITÉ 7 JOURS + CALENDRIER ═══ */}
      {!loading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <WeeklyActivityChart activities={stats?.recentActivity ?? []} />
          </div>
          <NeonCalendar />
        </div>
      )}

      {/* ═══ PRESENCE + WEATHER/ritual ROW ═══ */}
      {overview && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PresenceCard
            count={overview.activeUsersCount}
            users={overview.activeUsers}
          />
          <WeatherRitualCard
            weather={overview.weather}
            suggestion={overview.suggestion}
            activeUsersCount={overview.activeUsersCount}
          />
        </div>
      )}

      {/* ═══ ENRICHMENT MODULES: Safety + Wellness + Grocery ═══ */}
      <div id="module-bien-etre" className="scroll-mt-24">
      {enrichment && (
        <motion.div custom={delays[6]} variants={fadeUp} initial="hidden" animate="visible">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SafetyPanel
              contacts={enrichment.contacts}
              onRefresh={fetchEnrichment}
            />
            <WellnessPanel
              rituals={enrichment.rituals}
              moods={enrichment.moods}
              maintenance={enrichment.maintenance}
              timeFilter={enrichment.timeFilter}
              onRefresh={fetchEnrichment}
            />
          </div>
        </motion.div>
      )}

      {enrichment && (
        <motion.div custom={delays[7]} variants={fadeUp} initial="hidden" animate="visible">
          <GroceryList
            items={enrichment.groceries}
            onRefresh={fetchEnrichment}
          />
        </motion.div>
      )}
      </div>

      {/* ═══ SECRET VAULT ═══ */}
      <div id="module-coffre-fort" className="scroll-mt-24">
        <motion.div custom={delays[8]} variants={fadeUp} initial="hidden" animate="visible">
          <SecretVault />
        </motion.div>
      </div>

      {/* ═══ AMBIANCES SONORES & VIDÉO ═══ */}
      <div id="module-audio" className="scroll-mt-24">
        <motion.div custom={0.72} variants={fadeUp} initial="hidden" animate="visible">
          <AmbianceManager onOpenZones={() => setView('zones')} />
        </motion.div>
      </div>

      {/* ═══ TIPS SECTION ═══ */}
      <motion.div custom={delays[5]} variants={fadeUp} initial="hidden" animate="visible">
        <div className="glass rounded-xl overflow-hidden shadow-sm">
          <div className="p-5 pb-4 border-b border-border">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-serif font-semibold tracking-tight flex items-center gap-2.5">
                <div className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-gradient-to-br from-[var(--accent-primary)]/15 to-[#ff6b4a]/10 border border-[var(--accent-primary)]/10">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                </div>
                Conseils de la Maison
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 ml-[38px]">
              Astuces pour votre maison consciente
            </p>
          </div>

          <ScrollArea className="max-h-96 overflow-y-auto scrollbar-luxe">
            <div className="p-3 space-y-2">
              {luxuryTips.map((tip, i) => (
                <motion.div
                  key={tip.title}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    delay: delays[5] + 0.1 + i * 0.05,
                    duration: 0.4,
                    ease: 'easeOut',
                  }}
                  className="group/tip p-3 rounded-lg glass hover:bg-muted transition-colors duration-300 cursor-default"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-lg mt-0.5 shrink-0 filter drop-shadow-[0_0_4px_oklch(0.82_0.13_190/20%)]">
                      {tip.emoji}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground/90 leading-snug">{tip.title}</p>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{tip.desc}</p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </ScrollArea>
        </div>
      </motion.div>
    </div>
  );
}
