'use client';

/* ═══════════════════════════════════════════════════════
   CONFIGURATION GUIDÉE — Wizard 4 étapes (Phase 3)

   1. Foyer    : fuseau, contacts, code d'accès QR (Ext. 1)
   2. Pièces   : création rapide par modèles
   3. Widgets  : choix des widgets affichés par pièce
   4. Récap    : résumé + planche de QR imprimable (Ext. 3)
   ═══════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home,
  Building2,
  LayoutGrid,
  QrCode,
  Check,
  Plus,
  Printer,
  Loader2,
  Lock,
  LockOpen,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';

/* ─── Types ─── */
interface ZoneLite {
  id: string;
  name: string;
  icon: string;
  color: string;
  qrCode: string;
  widgets: string[];
}

interface QrSheetItem {
  name: string;
  svg: string;
  url: string;
}

const STEPS = [
  { key: 'foyer', label: 'Foyer', icon: Home },
  { key: 'pieces', label: 'Pièces', icon: Building2 },
  { key: 'widgets', label: 'Widgets', icon: LayoutGrid },
  { key: 'recap', label: 'Récap', icon: QrCode },
] as const;

/* ─── Modèles de pièces rapides ─── */
const ROOM_TEMPLATES: { name: string; icon: string; color: string }[] = [
  { name: 'Cuisine', icon: 'Utensils', color: 'gold' },
  { name: 'Salon', icon: 'Sofa', color: 'copper' },
  { name: 'Chambre', icon: 'Bed', color: 'violet' },
  { name: 'Salle de bain', icon: 'Bath', color: 'sky' },
  { name: 'Bureau', icon: 'Lamp', color: 'emerald' },
  { name: 'Entrée', icon: 'DoorOpen', color: 'rose' },
  { name: 'Jardin', icon: 'Flower2', color: 'gold' },
];

/* ─── Widgets disponibles (miroir du zone-manager) ─── */
const WIDGET_OPTIONS = [
  { key: 'weather', label: 'Météo' },
  { key: 'messages', label: 'Mur Familial' },
  { key: 'postits', label: 'Post-its' },
  { key: 'courses', label: 'Courses' },
  { key: 'vault', label: 'Coffre-fort' },
  { key: 'recipes', label: 'Recettes' },
  { key: 'ambiance', label: 'Ambiance' },
  { key: 'media', label: 'Multimédia' },
  { key: 'medialib', label: 'Bibliothèque photos' },
  { key: 'news', label: 'Actualités' },
  { key: 'wellness', label: 'Bien-être' },
  { key: 'timers', label: 'Minuteurs' },
  { key: 'sos', label: 'SOS' },
];

/* ─── Défauts par pièce (miroir de defaultWidgetsForZone côté API) ─── */
function defaultWidgetsForRoom(zoneName: string): string[] {
  const n = zoneName.toLowerCase();
  if (n.includes('cuisine')) return ['weather', 'recipes', 'news', 'postits', 'timers', 'courses', 'vault', 'sos'];
  if (n.includes('chambre')) return ['ambiance', 'media', 'medialib', 'wellness', 'weather', 'messages', 'sos'];
  if (n.includes('salon') || n.includes('séjour') || n.includes('sejour')) return ['weather', 'news', 'messages', 'courses', 'vault', 'ambiance', 'media', 'medialib', 'wellness', 'sos'];
  if (n.includes('bureau')) return ['weather', 'news', 'messages', 'timers', 'ambiance', 'courses', 'sos'];
  if (n.includes('bain') || n.includes('wc')) return ['weather', 'ambiance', 'wellness', 'timers', 'sos'];
  if (n.includes('entr')) return ['vault', 'weather', 'news', 'messages', 'courses', 'sos'];
  if (n.includes('jardin') || n.includes('garage') || n.includes('terrasse')) return ['weather', 'news', 'messages', 'courses', 'sos'];
  return ['weather', 'news', 'messages', 'courses', 'vault', 'wellness', 'sos'];
}

export default function GuidedConfig() {
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  /* ─── Step 1 : foyer ─── */
  const [timezone, setTimezone] = useState('Europe/Paris');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [codeEnabled, setCodeEnabled] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [householdName, setHouseholdName] = useState('');

  /* ─── Step 2 : pièces ─── */
  const [zones, setZones] = useState<ZoneLite[]>([]);
  const [newRoom, setNewRoom] = useState('');

  /* ─── Step 3 : widgets par zone ─── */
  const [widgetDraft, setWidgetDraft] = useState<Record<string, string[]>>({});
  const [savedZones, setSavedZones] = useState<Set<string>>(new Set());

  /* ─── Step 4 : planche QR (Ext. 3) ─── */
  const [qrSheet, setQrSheet] = useState<QrSheetItem[] | null>(null);

  /* ─── Chargement initial ─── */
  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, zonesRes] = await Promise.all([
        fetch('/api/household/settings'),
        fetch('/api/zones'),
      ]);
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        const s = data.settings || data;
        setTimezone(s.timezone || 'Europe/Paris');
        setContactPhone(s.contactPhone || '');
        setContactEmail(s.contactEmail || '');
        const code = s.scanAccessCode || '';
        setAccessCode(code);
        setCodeEnabled(!!code);
      }
      if (zonesRes.ok) {
        const data = await zonesRes.json();
        const list: ZoneLite[] = (data.zones || data || []).map((z: {
          id: string; name: string; icon: string; color: string; qrCode: string; config?: string;
        }) => ({
          id: z.id,
          name: z.name,
          icon: z.icon,
          color: z.color,
          qrCode: z.qrCode,
          widgets: (() => {
            try {
              const cfg = typeof z.config === 'string' ? JSON.parse(z.config) : z.config || {};
              return Array.isArray(cfg.widgets) ? cfg.widgets : defaultWidgetsForRoom(z.name);
            } catch {
              return defaultWidgetsForRoom(z.name);
            }
          })(),
        }));
        setZones(list);
        const draft: Record<string, string[]> = {};
        for (const z of list) draft[z.id] = z.widgets;
        setWidgetDraft(draft);
        setSavedZones(new Set());
      }
    } catch {
      toast.error('Chargement impossible');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  /* ─── Step 1 : sauvegarde foyer ─── */
  const saveFoyer = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/household/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timezone,
          contactPhone,
          contactEmail,
          scanAccessCode: codeEnabled ? accessCode.trim() : '',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Sauvegarde impossible');
        return false;
      }
      toast.success('Réglages du foyer enregistrés');
      return true;
    } catch {
      toast.error('Erreur réseau');
      return false;
    } finally {
      setSaving(false);
    }
  }, [timezone, contactPhone, contactEmail, codeEnabled, accessCode]);

  /* ─── Step 2 : création de pièce ─── */
  const addRoom = useCallback(async (name: string, icon: string, color: string) => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          icon,
          color,
          config: { widgets: defaultWidgetsForRoom(name) },
        }),
      });
      if (res.ok) {
        toast.success(`✅ ${name} ajoutée avec son QR`);
        await loadAll();
      } else {
        const err = await res.json().catch(() => null);
        toast.error(err?.error || 'Création impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  }, [loadAll]);

  /* ─── Step 3 : widgets d'une zone ─── */
  const saveWidgets = useCallback(async (zoneId: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/zones/${zoneId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: { widgets: widgetDraft[zoneId] || [] } }),
      });
      if (res.ok) {
        setSavedZones((prev) => new Set(prev).add(zoneId));
        toast.success('Widgets enregistrés');
      } else {
        toast.error('Sauvegarde impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  }, [widgetDraft]);

  const toggleWidget = useCallback((zoneId: string, key: string) => {
    setWidgetDraft((prev) => {
      const cur = prev[zoneId] || [];
      return {
        ...prev,
        [zoneId]: cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key],
      };
    });
    setSavedZones((prev) => {
      const next = new Set(prev);
      next.delete(zoneId);
      return next;
    });
  }, []);

  /* ─── Ext. 3 : planche de QR imprimables ─── */
  const buildQrSheet = useCallback(async () => {
    setSaving(true);
    try {
      const results = await Promise.all(
        zones.map(async (z) => {
          const res = await fetch(`/api/qrcode?zoneId=${z.id}`);
          if (!res.ok) return null;
          const data = await res.json();
          return { name: z.name, svg: data.svg as string, url: data.url as string } as QrSheetItem;
        }),
      );
      const sheet = results.filter(Boolean) as QrSheetItem[];
      if (sheet.length === 0) {
        toast.error('Aucun QR récupéré');
        return;
      }
      setQrSheet(sheet);
      toast.info(`Planche prête : ${sheet.length} QR — utilisez Ctrl+P / Cmd+P ou le bouton Imprimer`);
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  }, [zones]);

  const printSheet = useCallback(() => {
    try { window.print(); } catch { /* ignore */ }
  }, []);

  const nextStep = async () => {
    if (step === 0) {
      const ok = await saveFoyer();
      if (!ok) return;
    }
    setStep((s) => Math.min(s + 1, 3));
  };

  const roomsWithWidgets = useMemo(
    () => zones.filter((z) => (widgetDraft[z.id] || []).length > 0).length,
    [zones, widgetDraft],
  );

  /* ─── Rendu ─── */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-primary)]" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      {/* ─── En-tête ─── */}
      <div>
        <h1 className="text-2xl font-serif font-semibold text-foreground">Configuration guidée</h1>
        <p className="text-sm text-foreground/60 mt-1">
          Préparez votre maison en 4 étapes — foyer, pièces, widgets, QR codes.
        </p>
      </div>

      {/* ─── Stepper ─── */}
      <div className="flex items-center gap-1.5">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const active = i === step;
          const done = i < step;
          return (
            <button
              key={s.key}
              onClick={() => i <= step && setStep(i)}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)]'
                  : done
                    ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                    : 'bg-white/[0.03] border border-white/[0.06] text-foreground/45'
              }`}
            >
              {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{s.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {/* ═══════ ÉTAPE 1 : FOYER ═══════ */}
        {step === 0 && (
          <motion.section
            key="foyer"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="glass rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center gap-2 text-[var(--accent-primary)]">
              <Home className="w-4 h-4" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Le foyer</h2>
            </div>
            {householdName && (
              <p className="text-xs text-foreground/60">
                Foyer : <span className="text-foreground font-medium">{householdName}</span>
              </p>
            )}

            {/* Fuseau */}
            <label className="block">
              <span className="text-xs text-foreground/70">Fuseau horaire</span>
              <input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Europe/Paris"
                className="mt-1.5 w-full bg-black/30 border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-[var(--accent-primary)]/40"
              />
            </label>

            {/* Contacts */}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-foreground/70">Téléphone de contact</span>
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+33 6 12 34 56 78"
                  className="mt-1.5 w-full bg-black/30 border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-[var(--accent-primary)]/40"
                />
              </label>
              <label className="block">
                <span className="text-xs text-foreground/70">Email de contact</span>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="famille@exemple.fr"
                  className="mt-1.5 w-full bg-black/30 border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-[var(--accent-primary)]/40"
                />
              </label>
            </div>

            {/* Ext. 1 : code d'accès */}
            <div className="rounded-xl border border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {codeEnabled ? (
                    <Lock className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <LockOpen className="w-4 h-4 text-foreground/50" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-foreground">Code d&apos;accès foyer</p>
                    <p className="text-[11px] text-foreground/55">
                      Les QR du foyer demanderont ce code avant d&apos;afficher la maison.
                    </p>
                  </div>
                </div>
                <button
                  role="switch"
                  aria-checked={codeEnabled}
                  onClick={() => setCodeEnabled((v) => !v)}
                  className={`w-12 h-6 rounded-full relative transition-colors cursor-pointer ${
                    codeEnabled ? 'bg-emerald-500' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white absolute top-0.5 transition-all ${
                      codeEnabled ? 'left-[26px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              <AnimatePresence>
                {codeEnabled && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <input
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Ex : 4821"
                      inputMode="numeric"
                      className="w-full bg-black/30 border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm tracking-[0.25em] text-foreground focus:outline-none focus:border-[var(--accent-primary)]/40"
                    />
                    <p className="text-[10px] text-foreground/45 mt-1.5">
                      Le code reste enregistré sur la tablette qui l&apos;a saisi une fois (session).
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.section>
        )}

        {/* ═══════ ÉTAPE 2 : PIÈCES ═══════ */}
        {step === 1 && (
          <motion.section
            key="pieces"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="glass rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center gap-2 text-[var(--accent-primary)]">
              <Building2 className="w-4 h-4" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Les pièces</h2>
            </div>
            <p className="text-xs text-foreground/60">
              {zones.length} pièce{zones.length > 1 ? 's' : ''} configurée{zones.length > 1 ? 's' : ''} — chaque pièce reçoit son QR automatiquement.
            </p>

            {/* Modèles rapides */}
            <div>
              <p className="text-[10px] uppercase tracking-widest text-foreground/45 mb-2">Ajout rapide</p>
              <div className="flex flex-wrap gap-2">
                {ROOM_TEMPLATES.filter((t) => !zones.some((z) => z.name.toLowerCase() === t.name.toLowerCase())).map((t) => (
                  <button
                    key={t.name}
                    onClick={() => addRoom(t.name, t.icon, t.color)}
                    disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-foreground/80 hover:bg-[var(--accent-primary)]/10 hover:border-[var(--accent-primary)]/30 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3 h-3" />
                    {t.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Pièce personnalisée */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addRoom(newRoom, 'Home', 'gold');
                setNewRoom('');
              }}
              className="flex gap-2"
            >
              <input
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                placeholder="Autre pièce… (ex : Lingerie, Atelier)"
                className="flex-1 bg-black/30 border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-[var(--accent-primary)]/40"
              />
              <button
                type="submit"
                disabled={!newRoom.trim() || saving}
                className="px-4 py-2.5 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30 text-[var(--accent-primary)] text-sm font-medium hover:bg-[var(--accent-primary)]/25 transition-colors cursor-pointer disabled:opacity-50"
              >
                Ajouter
              </button>
            </form>

            {/* Liste existante */}
            <div className="space-y-1.5">
              {zones.map((z) => (
                <div key={z.id} className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-black/20 border border-white/[0.06]">
                  <span className="text-sm text-foreground">{z.name}</span>
                  <span className="text-[10px] font-mono text-foreground/40">
                    QR : …/{z.qrCode.slice(0, 14)}…
                  </span>
                </div>
              ))}
            </div>
          </motion.section>
        )}

        {/* ═══════ ÉTAPE 3 : WIDGETS ═══════ */}
        {step === 2 && (
          <motion.section
            key="widgets"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="space-y-4"
          >
            <div className="glass rounded-2xl p-6">
              <div className="flex items-center gap-2 text-[var(--accent-primary)]">
                <LayoutGrid className="w-4 h-4" />
                <h2 className="text-sm font-semibold uppercase tracking-wider">Widgets par pièce</h2>
              </div>
              <p className="text-xs text-foreground/60 mt-1">
                Choisissez ce que le téléphone affiche au scan de chaque pièce.
              </p>
            </div>

            {zones.length === 0 ? (
              <div className="glass rounded-2xl p-8 text-center">
                <p className="text-sm text-foreground/50">Ajoutez d&apos;abord des pièces à l&apos;étape précédente.</p>
              </div>
            ) : (
              zones.map((z) => (
                <div key={z.id} className="glass rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-foreground">{z.name}</p>
                    {savedZones.has(z.id) && (
                      <span className="flex items-center gap-1 text-[10px] text-emerald-400">
                        <Check className="w-3 h-3" /> enregistré
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WIDGET_OPTIONS.map((w) => {
                      const selected = (widgetDraft[z.id] || []).includes(w.key);
                      return (
                        <button
                          key={w.key}
                          onClick={() => toggleWidget(z.id, w.key)}
                          className={`text-[11px] px-2.5 py-1.5 rounded-lg border transition-all cursor-pointer ${
                            selected
                              ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                              : 'border-white/[0.06] text-foreground/50 hover:border-white/[0.15]'
                          }`}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => saveWidgets(z.id)}
                    disabled={saving}
                    className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Enregistrer {z.name}
                  </button>
                </div>
              ))
            )}
          </motion.section>
        )}

        {/* ═══════ ÉTAPE 4 : RÉCAP ═══════ */}
        {step === 3 && (
          <motion.section
            key="recap"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="space-y-4"
          >
            <div className="glass rounded-2xl p-6">
              <div className="flex items-center gap-2 text-[var(--accent-primary)]">
                <QrCode className="w-4 h-4" />
                <h2 className="text-sm font-semibold uppercase tracking-wider">Récapitulatif</h2>
              </div>
              <p className="text-xs text-foreground/60 mt-1">
                {zones.length} pièce{zones.length > 1 ? 's' : ''}, {roomsWithWidgets} avec widgets.
                {codeEnabled && ' 🔐 QR protégés par code d\'accès.'}
              </p>
              <div className="mt-4 space-y-1.5">
                {zones.map((z) => (
                  <div key={z.id} className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-black/20 border border-white/[0.06]">
                    <span className="text-sm text-foreground">{z.name}</span>
                    <span className="text-[10px] text-foreground/45">
                      {(widgetDraft[z.id] || []).length} widget{(widgetDraft[z.id] || []).length > 1 ? 's' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Ext. 3 : planche QR */}
            <div className="glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--accent-primary)]">
                  <Printer className="w-4 h-4" />
                  <h3 className="text-sm font-semibold">Planche de QR imprimables</h3>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={buildQrSheet}
                    disabled={saving || zones.length === 0}
                    className="text-xs px-3 py-2 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Générer'}
                  </button>
                  {qrSheet && (
                    <button
                      onClick={printSheet}
                      className="text-xs px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                    >
                      Imprimer
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-foreground/55">
                Imprimez puis découpez : un QR par pièce, à coller sur le meuble ou la porte. Chaque QR ouvre la page familiale de la pièce sur le téléphone.
              </p>

              {/* Planche (écran + impression) */}
              {qrSheet && (
                <div className="qr-sheet grid grid-cols-2 sm:grid-cols-3 gap-3 print:grid-cols-3 print:gap-4">
                  {qrSheet.map((q) => (
                    <div
                      key={q.url}
                      className="rounded-xl border border-white/[0.1] bg-white p-3 text-center print:break-inside-avoid"
                    >
                      <p className="text-sm font-semibold text-black mb-2">{q.name}</p>
                      <div
                        className="mx-auto w-full max-w-[160px] [&>svg]:w-full [&>svg]:h-auto"
                        dangerouslySetInnerHTML={{ __html: q.svg }}
                      />
                      <p className="mt-2 text-[9px] text-black/60 break-all">{q.url}</p>
                      {codeEnabled && (
                        <p className="mt-1 text-[10px] font-medium text-black/80">Code d&apos;accès requis 🔐</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* ─── Navigation ─── */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm text-foreground/60 hover:text-foreground transition-colors cursor-pointer disabled:opacity-30"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour
        </button>
        {step < 3 ? (
          <button
            onClick={nextStep}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] text-[#0a0a12] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Continuer'}
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <span className="text-xs text-foreground/45">Configuration terminée 🎉</span>
        )}
      </div>

      {/* ─── CSS impression (Ext. 3) ─── */}
      {qrSheet && (
        <style
          dangerouslySetInnerHTML={{
            __html: `@media print {
              body * { visibility: hidden !important; }
              .qr-sheet, .qr-sheet * { visibility: visible !important; }
              .qr-sheet { position: absolute; left: 0; top: 0; width: 100%; padding: 12px; }
            }`,
          }}
        />
      )}
    </div>
  );
}
