'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Settings,
  Home,
  Volume2,
  HeartPulse,
  BookOpen,
  MapPin,
  Palette,
  Bell,
  ChevronRight,
  Loader2,
  Wifi,
  Thermometer,
  UtensilsCrossed,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { TemplateSelector } from '@/components/themes/TemplateSelector';
import { NotificationSettingsPanel } from '@/components/notifications/NotificationSettingsPanel';
import { toast } from 'sonner';

/* ═══════════════════════════════════════════════════════
   MODULE MAISON — WiFi + Ville (météo exacte)
   Le WiFi enregistré s'affiche sur le QR d'Entrée et le QR
   Maison (mot de passe masqué au public, révélé au clic).
   La ville/coord. corrige la météo (Dakar 25°C et non Paris).
   ═══════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════
   MODULE MENU DE LA SEMAINE — midi/soir pour 7 jours,
   renseigné par l'admin, diffusé dans le QR CUISINE
   (carte « Menu du jour » : accueil + onglet Recettes).
   ═══════════════════════════════════════════════════════ */

interface MenuDayEntry {
  date: string;
  label: string;
  midi: string;
  soir: string;
}

function HouseholdMenuCard() {
  const [days, setDays] = useState<MenuDayEntry[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // 7 prochains jours (aujourd'hui → +6) + menus existants
    const week: MenuDayEntry[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() + i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      week.push({
        date: iso,
        label:
          i === 0
            ? `Aujourd'hui — ${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}`
            : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }),
        midi: '',
        soir: '',
      });
    }
    (async () => {
      try {
        const res = await fetch('/api/menu');
        if (res.ok) {
          const data = await res.json();
          const stored = (data.menu || {}) as Record<string, { midi?: string; soir?: string }>;
          for (const day of week) {
            day.midi = stored[day.date]?.midi ?? '';
            day.soir = stored[day.date]?.soir ?? '';
          }
        }
      } catch {
        /* chargement silencieux */
      } finally {
        setDays(week);
        setLoadingMenu(false);
      }
    })();
  }, []);

  const saveMenu = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const payload: Record<string, { midi: string; soir: string }> = {};
      for (const d of days) {
        if (d.midi.trim() || d.soir.trim()) {
          payload[d.date] = { midi: d.midi.trim(), soir: d.soir.trim() };
        }
      }
      const res = await fetch('/api/menu', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ menu: payload }),
      });
      if (res.ok) {
        toast.success('Menu enregistré — visible dans le QR Cuisine 🍽️');
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.18}>
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
        <UtensilsCrossed className="w-4 h-4" />
        Menu de la semaine (diffusé dans le QR Cuisine)
      </h2>
      <Card className="rounded-2xl border-border bg-card">
        <CardContent className="p-5">
          {loadingMenu ? (
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
              <span className="text-sm text-muted-foreground">Chargement du menu...</span>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {days.map((d, idx) => (
                  <div
                    key={d.date}
                    className="grid grid-cols-1 items-center gap-2 md:grid-cols-[180px_1fr_1fr]"
                  >
                    <p
                      className={cn(
                        'text-sm font-semibold truncate',
                        idx === 0 ? 'text-amber-500' : 'text-foreground/80',
                      )}
                    >
                      {d.label}
                    </p>
                    <input
                      value={d.midi}
                      onChange={(e) =>
                        setDays((prev) =>
                          prev.map((x) => (x.date === d.date ? { ...x, midi: e.target.value } : x)),
                        )
                      }
                      placeholder={`☀️ Midi — ${idx === 0 ? 'repas de midi' : 'midi'}`}
                      className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
                    />
                    <input
                      value={d.soir}
                      onChange={(e) =>
                        setDays((prev) =>
                          prev.map((x) => (x.date === d.date ? { ...x, soir: e.target.value } : x)),
                        )
                      }
                      placeholder={`🌙 Soir — ${idx === 0 ? 'repas du soir' : 'soir'}`}
                      className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
                    />
                  </div>
                ))}
              </div>
              <button
                onClick={saveMenu}
                disabled={saving}
                className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-500/15 text-sm font-semibold text-amber-500 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Enregistrer le menu de la semaine
              </button>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Laissez vide un jour sans menu — la carte du QR Cuisine n&apos;affiche que les
                jours renseignés.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function HouseholdModulesCard() {
  const [ssid, setSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiId, setWifiId] = useState<string | null>(null);
  const [cityName, setCityName] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        // WiFi existant (coffre-fort public type « wifi »)
        const res = await fetch('/api/vault');
        if (res.ok) {
          const data = await res.json();
          const wifi = (data.secrets || []).find((s: { type: string }) => s.type === 'wifi');
          if (wifi) {
            setWifiId(wifi.id);
            setSsid(wifi.title || '');
            setWifiPassword(wifi.password || '');
          }
        }
        // Ville du foyer (météo)
        const res2 = await fetch('/api/household/settings');
        if (res2.ok) {
          const data2 = await res2.json();
          if (data2.cityName) setCityName(data2.cityName);
        }
      } catch {
        /* chargement silencieux */
      }
    })();
  }, []);

  const saveWifi = async () => {
    if (!ssid.trim() || !wifiPassword.trim() || saving) return;
    setSaving(true);
    try {
      const payload = {
        title: ssid.trim(),
        username: 'Réseau WiFi du foyer',
        password: wifiPassword.trim(),
        type: 'wifi',
        isPublic: true,
      };
      const res = await fetch('/api/vault', {
        method: wifiId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wifiId ? { id: wifiId, ...payload } : payload),
      });
      const data = await res.json();
      if (res.ok && (data.success !== false)) {
        if (!wifiId && data.secret?.id) setWifiId(data.secret.id);
        toast.success('WiFi enregistré — visible sur le QR d\u2019Entrée et le QR Maison');
      } else {
        toast.error(data.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const saveCity = async () => {
    if (!cityName.trim() || saving) return;
    setSaving(true);
    try {
      const hasCoords = lat.trim() && lon.trim();
      const res = await fetch('/api/household/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cityName: cityName.trim(),
          coordinates: hasCoords
            ? { lat: parseFloat(lat), lon: parseFloat(lon) }
            : null,
        }),
      });
      if (res.ok) {
        toast.success('Ville enregistrée — la météo des QR correspond à votre lieu');
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.15}>
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
        <Wifi className="w-4 h-4" />
        Module maison — WiFi &amp; localisation
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* ── WiFi ── */}
        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-5">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center">
                <Wifi className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">WiFi de la maison</p>
                <p className="text-[11px] text-muted-foreground">Affiché sur le QR d&apos;Entrée et le QR Maison — mot de passe caché au public</p>
              </div>
            </div>
            <div className="space-y-2.5">
              <input
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                placeholder="Nom du réseau (ex: MAELLIS-Maison)"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-cyan-500/40"
              />
              <input
                type="text"
                value={wifiPassword}
                onChange={(e) => setWifiPassword(e.target.value)}
                placeholder="Mot de passe WiFi"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-cyan-500/40"
              />
              <button
                onClick={saveWifi}
                disabled={!ssid.trim() || !wifiPassword.trim() || saving}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500/15 text-sm font-semibold text-cyan-400 transition-colors hover:bg-cyan-500/25 disabled:opacity-40"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {wifiId ? 'Mettre à jour le WiFi' : 'Enregistrer le WiFi'}
              </button>
            </div>
          </CardContent>
        </Card>

        {/* ── Ville / météo ── */}
        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-5">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center">
                <Thermometer className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Ville du foyer (météo)</p>
                <p className="text-[11px] text-muted-foreground">Corrige la météo affichée sur tous les QR (ex: Dakar)</p>
              </div>
            </div>
            <div className="space-y-2.5">
              <input
                value={cityName}
                onChange={(e) => setCityName(e.target.value)}
                placeholder="Ville (ex: Dakar)"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="Latitude (opt.)"
                  inputMode="decimal"
                  className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
                />
                <input
                  value={lon}
                  onChange={(e) => setLon(e.target.value)}
                  placeholder="Longitude (opt.)"
                  inputMode="decimal"
                  className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
                />
              </div>
              <button
                onClick={saveCity}
                disabled={!cityName.trim() || saving}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-500/15 text-sm font-semibold text-amber-400 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Enregistrer la ville
              </button>
            </div>
          </CardContent>
        </Card>
      </div>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   MAELLIS — Dashboard Settings Index Page

   Shows current household info, quick links to sub-pages,
   TemplateSelector and NotificationSettingsPanel.
   ═══════════════════════════════════════════════════════ */

interface HouseholdInfo {
  name: string;
  type: string;
  templateSlug: string;
}

interface SettingsLink {
  href: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  color: string;
}

const SETTINGS_LINKS: SettingsLink[] = [
  {
    href: '/dashboard/settings/voice',
    label: 'Voix',
    description: 'Nom de l\'assistant, mot de réveil, paramètres vocaux',
    icon: <Volume2 className="w-5 h-5" />,
    color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
  },
  {
    href: '/dashboard/settings/health',
    label: 'Santé',
    description: 'Rappels médicaments, bien-être, urgence',
    icon: <HeartPulse className="w-5 h-5" />,
    color: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
  },
  {
    href: '/dashboard/settings/knowledge',
    label: 'Connaissances',
    description: 'FAQ, informations logement, base de connaissances',
    icon: <BookOpen className="w-5 h-5" />,
    color: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
  },
  {
    href: '/dashboard/settings/activities',
    label: 'Activités',
    description: 'Sorties, partenaires, recommandations locales',
    icon: <MapPin className="w-5 h-5" />,
    color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.08,
      duration: 0.4,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  }),
};

export default function SettingsPage() {
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchHousehold() {
      try {
        const res = await fetch('/api/household/settings');
        if (res.ok) {
          const data = await res.json();
          setHousehold({
            name: data.name || 'Mon Foyer',
            type: data.type || 'home',
            templateSlug: data.templateSlug || 'nexus-modern',
          });
        } else {
          // Fallback
          setHousehold({ name: 'Mon Foyer', type: 'home', templateSlug: 'nexus-modern' });
        }
      } catch {
        setHousehold({ name: 'Mon Foyer', type: 'home', templateSlug: 'nexus-modern' });
      } finally {
        setLoading(false);
      }
    }
    fetchHousehold();
  }, []);

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Page Header */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex items-center gap-4"
      >
        <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
          <Settings className="w-6 h-6 text-cyan-400" />
        </div>
        <div>
          <h1 className="text-2xl font-serif font-bold text-foreground">
            Paramètres
          </h1>
          <p className="text-sm text-muted-foreground">
            Configurez votre foyer et vos préférences
          </p>
        </div>
      </motion.div>

      {/* Household Info Card */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={0.1}
      >
        <Card className="rounded-2xl border-border bg-card overflow-hidden">
          <CardContent className="p-5">
            {loading ? (
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-primary animate-spin" />
                <span className="text-sm text-muted-foreground">Chargement...</span>
              </div>
            ) : household ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-primary/15 flex items-center justify-center">
                    <Home className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-foreground">
                      {household.name}
                    </h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400">
                        Maison
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {household.templateSlug}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </motion.div>

      {/* Module maison : WiFi + ville (météo exacte) */}
      <HouseholdModulesCard />

      {/* Module Menu de la semaine (QR Cuisine) */}
      <HouseholdMenuCard />

      {/* Quick Links */}
      <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.2}>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
          <Settings className="w-4 h-4" />
          Réglages rapides
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SETTINGS_LINKS.map((link, idx) => (
            <motion.a
              key={link.href}
              href={link.href}
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              custom={0.3 + idx * 0.08}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              className="flex items-center gap-4 p-4 rounded-xl border border-border bg-card hover:border-primary/30 transition-all duration-300 group"
            >
              <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center border shrink-0', link.color)}>
                {link.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {link.label}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {link.description}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </motion.a>
          ))}
        </div>
      </motion.div>

      {/* Template Selector */}
      <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.6}>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
          <Palette className="w-4 h-4" />
          Thème visuel
        </h2>
        <TemplateSelector showSeasonal={false} />
      </motion.div>

      {/* Notification Settings */}
      <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.8}>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
          <Bell className="w-4 h-4" />
          Notifications
        </h2>
        <NotificationSettingsPanel />
      </motion.div>
    </div>
  );
}
