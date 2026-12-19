'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Pencil,
  CheckCircle2,
  Loader2,
  MapPin,
  Info,
  Clapperboard,
  LayoutGrid,
  Utensils,
  Bed,
  Bath,
  Sofa,
  DoorOpen,
  Lamp,
  WashingMachine,
  Sun,
  Warehouse,
  Gamepad2,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppStore } from '@/store/app-store';

/* ═══════════════════════════════════════════════════════════════
   PAGE DÉDIÉE — MODIFIER UNE ZONE (remplace l'ancienne modale)

   Ouverte par le crayon d'une carte zone : formulaire complet
   sur une vraie page (nom, infos affichées au scan, multimédia
   YouTube, widgets par zone, icône, couleur) puis PUT /api/zones/[id].
   ═══════════════════════════════════════════════════════════════ */

const ZONE_ICONS = [
  { icon: 'Utensils', label: 'Cuisine', component: Utensils },
  { icon: 'Bed', label: 'Chambre', component: Bed },
  { icon: 'Bath', label: 'Salle de bain', component: Bath },
  { icon: 'Sofa', label: 'Salon', component: Sofa },
  { icon: 'DoorOpen', label: 'Entrée', component: DoorOpen },
  { icon: 'Lamp', label: 'Bureau', component: Lamp },
  { icon: 'WashingMachine', label: 'Buanderie', component: WashingMachine },
  { icon: 'Sun', label: 'Terrasse', component: Sun },
  { icon: 'Warehouse', label: 'Garage', component: Warehouse },
  { icon: 'Gamepad2', label: 'Salle de jeux', component: Gamepad2 },
];

const ZONE_COLORS = [
  { name: 'Or', value: 'gold', hex: '#00e5d0' },
  { name: 'Cuivre', value: 'copper', hex: '#ff6b4a' },
  { name: 'Violet', value: 'violet', hex: '#8b5cf6' },
  { name: 'Émeraude', value: 'emerald', hex: '#34d399' },
  { name: 'Rose', value: 'rose', hex: '#fb7185' },
  { name: 'Ciel', value: 'sky', hex: '#38bdf8' },
];

/* ── Widgets disponibles sur la page de scan d'une zone ── */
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

interface ZoneConfig {
  displayMessage?: string;
  youtubeUrl?: string;
  youtubeLabel?: string;
  widgets?: string[];
  [key: string]: unknown;
}

interface ZoneData {
  id: string;
  name: string;
  icon: string;
  color: string;
  qrCode: string;
  config?: ZoneConfig | null;
}

export function ZoneEdit() {
  const { selectedZoneId, setView } = useAppStore();
  const [zone, setZone] = useState<ZoneData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form
  const [formName, setFormName] = useState('');
  const [formIcon, setFormIcon] = useState('Utensils');
  const [formColor, setFormColor] = useState('gold');
  const [formMessage, setFormMessage] = useState('');
  const [formYoutubeUrl, setFormYoutubeUrl] = useState('');
  const [formYoutubeLabel, setFormYoutubeLabel] = useState('');
  const [formWidgets, setFormWidgets] = useState<string[]>([]);

  const fetchZone = useCallback(async () => {
    if (!selectedZoneId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/zones/${selectedZoneId}`);
      if (res.ok) {
        const data = await res.json();
        const z = (data.zone || data) as ZoneData;
        setZone(z);
        // Pré-remplir le formulaire avec les infos RÉELLES de la zone
        setFormName(z.name || '');
        setFormIcon(z.icon || 'Utensils');
        setFormColor(z.color || 'gold');
        setFormMessage(z.config?.displayMessage || '');
        setFormYoutubeUrl(z.config?.youtubeUrl || '');
        setFormYoutubeLabel(z.config?.youtubeLabel || '');
        setFormWidgets(Array.isArray(z.config?.widgets) ? (z.config!.widgets as string[]) : []);
      } else {
        toast.error('Zone introuvable');
      }
    } catch {
      toast.error('Erreur de connexion au serveur');
    } finally {
      setLoading(false);
    }
  }, [selectedZoneId]);

  useEffect(() => {
    fetchZone();
  }, [fetchZone]);

  const handleSave = async () => {
    if (!selectedZoneId || !formName.trim()) {
      toast.error('Veuillez entrer un nom de zone');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/zones/${selectedZoneId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formName.trim(),
          icon: formIcon,
          color: formColor,
          config: {
            ...((zone?.config as Record<string, unknown>) || {}),
            displayMessage: formMessage.trim(),
            youtubeUrl: formYoutubeUrl.trim(),
            youtubeLabel: formYoutubeLabel.trim(),
            widgets: formWidgets,
          },
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || 'Erreur lors de la modification');
        return;
      }
      toast.success('Zone modifiée — appliquée au QR de cette pièce ✅');
      setView('zones');
    } catch {
      toast.error('Erreur de connexion au serveur');
    } finally {
      setSaving(false);
    }
  };

  /* ── No zone selected ── */
  if (!selectedZoneId) {
    return (
      <div className="text-center py-20">
        <MapPin className="w-14 h-14 text-[#64748b] mx-auto mb-4" />
        <p className="text-[#64748b] font-serif text-lg">Aucune zone sélectionnée</p>
        <Button
          variant="ghost"
          className="mt-4 text-[var(--accent-primary)]"
          onClick={() => setView('zones')}
        >
          Voir les zones
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6 max-w-3xl mx-auto">
        <Skeleton className="h-10 w-64 bg-white/[0.06]" />
        <Skeleton className="h-40 w-full rounded-2xl bg-white/[0.06]" />
        <Skeleton className="h-64 w-full rounded-2xl bg-white/[0.06]" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* ── Header ── */}
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="flex items-center justify-between flex-wrap gap-3"
      >
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setView('zones')}
            className="text-[#64748b] hover:text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/10 rounded-xl h-10 w-10"
            aria-label="Retour aux zones"
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)]/15 flex items-center justify-center">
              <Pencil className="w-5 h-5 text-[var(--accent-primary)]" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-serif font-bold text-[#e2e8f0]">
                Modifier « {zone?.name || 'zone'} »
              </h1>
              <p className="text-xs text-[#475569] font-mono">{zone?.qrCode}</p>
            </div>
          </div>
        </div>
        <Button
          onClick={handleSave}
          disabled={saving || !formName.trim()}
          className="bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_16px_var(--accent-primary-glow)] disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin text-[#04201c]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 mr-2" />
          )}
          Enregistrer
        </Button>
      </motion.div>

      {/* ── Identité de la zone ── */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05, duration: 0.4 }}>
        <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
          <CardContent className="p-6 space-y-5">
            <div className="space-y-2">
              <Label className="text-[#94a3b8] text-sm">Nom de la zone</Label>
              <Input
                placeholder="Ex: Cuisine, Chambre…"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                disabled={saving}
                className="glass bg-white/[0.04] border-white/[0.08] text-[#e2e8f0] placeholder:text-[#475569] focus:border-[var(--accent-primary)]/40"
              />
            </div>

            {/* Infos affichées au scan */}
            <div className="space-y-2">
              <Label className="text-[#94a3b8] text-sm flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Infos affichées au scan
              </Label>
              <Textarea
                placeholder="Ex: WiFi : Maison_5G (mot de passe : bonjour123)&#10;Le dîner est servi à 19h — installez-vous au salon"
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                disabled={saving}
                rows={3}
                className="glass bg-white/[0.04] border-white/[0.08] text-[#e2e8f0] placeholder:text-[#475569] focus:border-[var(--accent-primary)]/40 resize-none text-sm"
              />
              <p className="text-[11px] text-[#475569] leading-relaxed">
                Ces infos apparaissent en premier quand quelqu&apos;un scanne le QR de cette zone.
              </p>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* ── Multimédia : vidéo YouTube affichée au scan ── */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.4 }}>
        <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
          <CardContent className="p-6 space-y-2.5">
            <Label className="text-[#94a3b8] text-sm flex items-center gap-1.5">
              <Clapperboard className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Multimédia — vidéo YouTube (optionnel)
            </Label>
            <Input
              placeholder="https://www.youtube.com/watch?v=…"
              value={formYoutubeUrl}
              onChange={(e) => setFormYoutubeUrl(e.target.value)}
              disabled={saving}
              className="glass bg-white/[0.04] border-white/[0.08] text-[#e2e8f0] placeholder:text-[#475569] focus:border-[var(--accent-primary)]/40 text-sm"
            />
            <Input
              placeholder="Titre affiché (ex: Concert détente, Film famille…)"
              value={formYoutubeLabel}
              onChange={(e) => setFormYoutubeLabel(e.target.value)}
              disabled={saving}
              className="glass bg-white/[0.04] border-white/[0.08] text-[#e2e8f0] placeholder:text-[#475569] focus:border-[var(--accent-primary)]/40 text-sm"
            />
            <p className="text-[11px] text-[#475569] leading-relaxed">
              Collez un lien YouTube (classique, youtu.be ou Shorts) : la vidéo s&apos;affiche
              en tête de la page de scan de cette zone. Pour plusieurs vidéos par rubriques,
              utilisez le module <strong className="font-semibold">YouTube</strong>.
            </p>
          </CardContent>
        </Card>
      </motion.div>

      {/* ── Widgets affichés au scan ── */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.4 }}>
        <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
          <CardContent className="p-6 space-y-2.5">
            <Label className="text-[#94a3b8] text-sm flex items-center gap-1.5">
              <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Widgets affichés au scan
            </Label>
            <div className="flex flex-wrap gap-2">
              {WIDGET_OPTIONS.map((w) => {
                const active = formWidgets.includes(w.key);
                return (
                  <button
                    key={w.key}
                    type="button"
                    onClick={() =>
                      setFormWidgets((prev) =>
                        prev.includes(w.key)
                          ? prev.filter((k) => k !== w.key)
                          : [...prev, w.key],
                      )
                    }
                    disabled={saving}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all duration-300 ${
                      active
                        ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                        : 'border-white/[0.08] text-[#64748b] hover:text-[#94a3b8] hover:bg-white/[0.03]'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#475569] leading-relaxed">
              {formWidgets.length > 0
                ? `${formWidgets.length} widget${formWidgets.length > 1 ? 's' : ''} sélectionné${formWidgets.length > 1 ? 's' : ''} — la page de scan affichera uniquement ces blocs.`
                : 'Aucun widget sélectionné : des widgets par défaut adaptés à la pièce seront affichés (ex: Cuisine → recettes, post-its, minuteurs).'}
            </p>
          </CardContent>
        </Card>
      </motion.div>

      {/* ── Apparence : icône + couleur ── */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.4 }}>
        <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
          <CardContent className="p-6 space-y-5">
            <div className="space-y-2">
              <Label className="text-[#94a3b8] text-sm">Icône</Label>
              <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
                {ZONE_ICONS.map((item) => {
                  const IconComp = item.component;
                  const isSelected = formIcon === item.icon;
                  return (
                    <button
                      key={item.icon}
                      type="button"
                      onClick={() => setFormIcon(item.icon)}
                      disabled={saving}
                      className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition-all duration-300 ${
                        isSelected
                          ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/10 shadow-[0_0_12px_var(--accent-primary-glow)]'
                          : 'border-white/[0.06] hover:border-white/[0.15] hover:bg-white/[0.03]'
                      }`}
                    >
                      <IconComp
                        className={`w-5 h-5 ${isSelected ? 'text-[var(--accent-primary)]' : 'text-[#64748b]'}`}
                      />
                      <span
                        className={`text-[9px] leading-tight truncate w-full text-center ${
                          isSelected ? 'text-[var(--accent-primary)]' : 'text-[#475569]'
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-[#94a3b8] text-sm">Couleur</Label>
              <div className="flex gap-3 flex-wrap">
                {ZONE_COLORS.map((color) => {
                  const isSelected = formColor === color.value;
                  return (
                    <button
                      key={color.value}
                      type="button"
                      onClick={() => setFormColor(color.value)}
                      disabled={saving}
                      className={`relative w-9 h-9 rounded-full transition-all duration-300 ${
                        isSelected
                          ? 'ring-2 ring-offset-2 ring-offset-[#04201c]'
                          : 'hover:ring-1 hover:ring-offset-1 hover:ring-offset-[#04201c]'
                      }`}
                      style={{
                        backgroundColor: color.hex,
                        ...(isSelected ? { boxShadow: `0 0 16px ${color.hex}40` } : {}),
                      }}
                      title={color.name}
                      aria-label={`Couleur : ${color.name}`}
                    >
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 absolute inset-0 m-auto text-white drop-shadow-md" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* ── Barre d'actions bas de page ── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.4 }}
        className="flex items-center justify-end gap-3 pb-4"
      >
        <Button
          variant="ghost"
          onClick={() => setView('zones')}
          disabled={saving}
          className="text-[#64748b] hover:text-[#e2e8f0] hover:bg-white/[0.04]"
        >
          Annuler
        </Button>
        <Button
          onClick={handleSave}
          disabled={saving || !formName.trim()}
          className="bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_16px_var(--accent-primary-glow)] disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin text-[#04201c]" />
          ) : (
            <Sparkles className="w-4 h-4 mr-2" />
          )}
          Enregistrer les modifications
        </Button>
      </motion.div>
    </div>
  );
}
