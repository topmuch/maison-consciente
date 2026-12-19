'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import QRCode from 'react-qr-code';
import {
  Home,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  QrCode,
  Download,
  Printer,
  Copy,
  ExternalLink,
  Plus,
  X,
  Utensils,
  Sofa,
  Bed,
  Bath,
  DoorOpen,
  Lamp,
  WashingMachine,
  Sun,
  Warehouse,
  Gamepad2,
  Flower2,
  Coffee,
  MapPin,
  ScanLine,
  Wand2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAppStore } from '@/store/app-store';
import { useAuthStore } from '@/store/auth-store';

/* ═══════════════════════════════════════════════════════════════
   ONBOARDING PIÈCES + QR CODES — Dashboard Particulier

   Wizard 4 étapes :
   1. Bienvenue + nom du logement
   2. Sélection / création des pièces
   3. Génération automatique (création des zones + slugs QR)
   4. Planche QR : télécharger PNG, imprimer, ouvrir la page scan

   Marque l'onboarding comme terminé via /api/onboarding/complete.
   ═══════════════════════════════════════════════════════════════ */

/* ─── Constantes pièces & style ─── */

const ROOM_PRESETS: { name: string; icon: string }[] = [
  { name: 'Cuisine', icon: 'Utensils' },
  { name: 'Salon', icon: 'Sofa' },
  { name: 'Chambre', icon: 'Bed' },
  { name: 'Salle de bain', icon: 'Bath' },
  { name: 'Entrée', icon: 'DoorOpen' },
  { name: 'Bureau', icon: 'Lamp' },
  { name: 'Buanderie', icon: 'WashingMachine' },
  { name: 'Terrasse', icon: 'Sun' },
  { name: 'Garage', icon: 'Warehouse' },
  { name: 'Salle de jeux', icon: 'Gamepad2' },
];

const CUSTOM_ICONS: { icon: string; label: string; component: LucideIcon }[] = [
  { icon: 'Flower2', label: 'Jardin', component: Flower2 },
  { icon: 'Coffee', label: 'Café', component: Coffee },
  { icon: 'Utensils', label: 'Cuisine', component: Utensils },
  { icon: 'Sofa', label: 'Salon', component: Sofa },
  { icon: 'Bed', label: 'Chambre', component: Bed },
  { icon: 'Bath', label: 'Bain', component: Bath },
  { icon: 'DoorOpen', label: 'Entrée', component: DoorOpen },
  { icon: 'Lamp', label: 'Bureau', component: Lamp },
  { icon: 'WashingMachine', label: 'Buanderie', component: WashingMachine },
  { icon: 'Sun', label: 'Terrasse', component: Sun },
  { icon: 'Warehouse', label: 'Garage', component: Warehouse },
  { icon: 'Gamepad2', label: 'Jeux', component: Gamepad2 },
];

const PALETTE: { name: string; hex: string }[] = [
  { name: 'gold', hex: '#00e5d0' },
  { name: 'copper', hex: '#ff6b4a' },
  { name: 'violet', hex: '#8b5cf6' },
  { name: 'emerald', hex: '#34d399' },
  { name: 'rose', hex: '#fb7185' },
  { name: 'sky', hex: '#38bdf8' },
];

function iconComponent(name: string): LucideIcon {
  return CUSTOM_ICONS.find((i) => i.icon === name)?.component || MapPin;
}

function paletteColor(name: string): string {
  return PALETTE.find((c) => c.name === name)?.hex || PALETTE[0].hex;
}

const TOTAL_STEPS = 4;

const stepVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? 48 : -48,
    filter: 'blur(4px)',
  }),
  center: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction > 0 ? -48 : 48,
    filter: 'blur(4px)',
    transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  }),
};

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.06, duration: 0.4, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  }),
};

/* ─── Types locaux ─── */

interface RoomDraft {
  uid: string;
  name: string;
  icon: string;
  color: string;
}

interface ResolvedZone {
  id: string;
  name: string;
  icon: string;
  color: string;
  qrCode: string;
  isNew: boolean;
}

/* ─── Helpers QR (PNG + impression) ─── */

function qrSvgString(svgId: string): string | null {
  const svg = document.getElementById(svgId);
  if (!svg) return null;
  return new XMLSerializer().serializeToString(svg);
}

function svgToPngDataUrl(svgData: string, size = 800): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('canvas indisponible'));
        return;
      }
      // Fond blanc standard — QR scannable et prêt pour l'impression
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, size * 0.06, size * 0.06, size * 0.88, size * 0.88);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('chargement SVG échoué'));
    img.src = 'data:image/svg+xml;base64,' + btoa(svgData);
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ═══════════════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
   ═══════════════════════════════════════════════════════════════ */

export function RoomOnboarding() {
  const setView = useAppStore((s) => s.setView);
  const { user, householdName } = useAuthStore();

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);

  // Étape 1 — logement
  const [homeName, setHomeName] = useState(householdName || '');

  // Étape 2 — pièces
  const [rooms, setRooms] = useState<RoomDraft[]>([]);
  const [customName, setCustomName] = useState('');
  const [customIcon, setCustomIcon] = useState('Flower2');
  const [existingZones, setExistingZones] = useState<ResolvedZone[]>([]);

  // Étape 3 — génération
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const generationStartedRef = useRef(false);

  // Étape 4 — planche QR
  const [resolvedZones, setResolvedZones] = useState<ResolvedZone[]>([]);
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const canManage = user?.role === 'owner' || user?.role === 'superadmin';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  /* ─── Zones existantes (éviter les doublons) ─── */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/zones');
        if (!res.ok) return;
        const data = await res.json();
        const raw = Array.isArray(data.zones) ? data.zones : [];
        if (!cancelled) {
          setExistingZones(
            raw.map((z: { id: string; name: string; icon: string; color: string; qrCode: string }) => ({
              id: z.id,
              name: z.name,
              icon: z.icon,
              color: z.color,
              qrCode: z.qrCode,
              isNew: false,
            })),
          );
        }
      } catch {
        // silencieux — l'onboarding fonctionne aussi sans zones existantes
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const existingNames = useMemo(
    () => new Set(existingZones.map((z) => z.name.trim().toLowerCase())),
    [existingZones],
  );

  const roomNames = useMemo(
    () => new Set(rooms.map((r) => r.name.trim().toLowerCase())),
    [rooms],
  );

  /* ─── Navigation ─── */
  const goNext = useCallback(() => {
    setDirection(1);
    setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1));
  }, []);

  const goBack = useCallback(() => {
    setDirection(-1);
    setStep((s) => Math.max(s - 1, 0));
  }, []);

  const skipOnboarding = useCallback(() => {
    try {
      window.localStorage.setItem('maellis-onboarding', 'skipped');
    } catch {
      // storage indisponible
    }
    toast.info('Configuration reportée — retrouvez l\'assistant dans l\'onglet Zones');
    setView('dashboard');
  }, [setView]);

  /* ─── Gestion des pièces ─── */
  const togglePreset = useCallback(
    (preset: { name: string; icon: string }) => {
      const key = preset.name.trim().toLowerCase();
      if (existingNames.has(key)) {
        toast.info(`« ${preset.name} » existe déjà — son QR sera inclus`);
        return;
      }
      setRooms((prev) => {
        const found = prev.find((r) => r.name.trim().toLowerCase() === key);
        if (found) {
          return prev.filter((r) => r.uid !== found.uid);
        }
        return [
          ...prev,
          {
            uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: preset.name,
            icon: preset.icon,
            color: PALETTE[prev.length % PALETTE.length].name,
          },
        ];
      });
    },
    [existingNames],
  );

  const addCustomRoom = useCallback(() => {
    const name = customName.trim();
    if (!name) {
      toast.error('Entrez le nom de la pièce');
      return;
    }
    if (name.length > 50) {
      toast.error('Nom trop long (50 caractères max)');
      return;
    }
    const key = name.toLowerCase();
    if (existingNames.has(key) || roomNames.has(key)) {
      toast.error('Cette pièce est déjà dans la liste');
      return;
    }
    setRooms((prev) => [
      ...prev,
      {
        uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        icon: customIcon,
        color: PALETTE[prev.length % PALETTE.length].name,
      },
    ]);
    setCustomName('');
    toast.success(`Pièce « ${name} » ajoutée`);
  }, [customName, customIcon, existingNames, roomNames]);

  const removeRoom = useCallback((uid: string) => {
    setRooms((prev) => prev.filter((r) => r.uid !== uid));
  }, []);

  const renameRoom = useCallback((uid: string, name: string) => {
    setRooms((prev) => prev.map((r) => (r.uid === uid ? { ...r, name } : r)));
  }, []);

  /* ─── Étape 3 : génération des zones ─── */
  const runGeneration = useCallback(async () => {
    const toCreate = [...rooms];
    const created: ResolvedZone[] = [];
    let failures = 0;

    for (let i = 0; i < toCreate.length; i++) {
      const room = toCreate[i];
      setProgressLabel(`Création de « ${room.name} » (${i + 1}/${toCreate.length})…`);
      try {
        const res = await fetch('/api/zones', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: room.name.trim(), icon: room.icon, color: room.color }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && data?.zone) {
          created.push({
            id: data.zone.id,
            name: data.zone.name,
            icon: data.zone.icon,
            color: data.zone.color,
            qrCode: data.zone.qrCode,
            isNew: true,
          });
        } else {
          failures += 1;
        }
      } catch {
        failures += 1;
      }
      setProgress(Math.round(((i + 1) / toCreate.length) * 100));
    }

    const board = [...existingZones, ...created];
    setResolvedZones(board);
    if (failures > 0) {
      toast.error(`${failures} pièce(s) n'ont pas pu être créée(s)`);
    } else if (created.length > 0) {
      toast.success(`${created.length} pièce(s) configurée(s) avec leurs QR codes`);
    } else {
      toast.info('Vos QR codes existants sont prêts');
    }
    setDirection(1);
    setStep(3);
  }, [rooms, existingZones]);

  // Déclenche la génération à l'entrée à l'étape 2 (une seule fois)
  useEffect(() => {
    if (step !== 2 || generationStartedRef.current) return;
    generationStartedRef.current = true;
    const timer = setTimeout(() => {
      runGeneration();
    }, 600);
    return () => clearTimeout(timer);
  }, [step, runGeneration]);

  /* ─── Étape 4 : actions QR ─── */
  const scanUrl = useCallback(
    (qrCode: string) => `${origin}/scan/${qrCode}`,
    [origin],
  );

  const handleDownloadPng = useCallback(
    async (zone: ResolvedZone) => {
      const svgData = qrSvgString(`onb-qr-${zone.id}`);
      if (!svgData) {
        toast.error('QR introuvable');
        return;
      }
      try {
        const pngUrl = await svgToPngDataUrl(svgData);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `qr-${zone.qrCode}.png`;
        a.click();
      } catch {
        toast.error('Téléchargement impossible');
      }
    },
    [],
  );

  const handleDownloadAll = useCallback(async () => {
    if (resolvedZones.length === 0) return;
    setBusy(true);
    try {
      for (const zone of resolvedZones) {
        const svgData = qrSvgString(`onb-qr-${zone.id}`);
        if (!svgData) continue;
        try {
          const pngUrl = await svgToPngDataUrl(svgData);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `qr-${zone.qrCode}.png`;
          a.click();
          await new Promise((r) => setTimeout(r, 300));
        } catch {
          // continue avec les suivants
        }
      }
      toast.success('Tous les QR codes ont été téléchargés');
    } finally {
      setBusy(false);
    }
  }, [resolvedZones]);

  const handlePrint = useCallback(() => {
    if (resolvedZones.length === 0) return;
    const cards = resolvedZones
      .map((zone) => {
        const svgData = qrSvgString(`onb-qr-${zone.id}`);
        return `
          <div class="card">
            <h2>${escapeHtml(zone.name)}</h2>
            <div class="qr">${svgData || ''}</div>
            <p class="url">${escapeHtml(scanUrl(zone.qrCode))}</p>
            <p class="hint">Scannez pour découvrir les suggestions de cette pièce</p>
          </div>`;
      })
      .join('');

    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) {
      toast.error('Autorisez les fenêtres pop-up pour imprimer');
      return;
    }
    win.document.write(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>QR Codes — ${escapeHtml(homeName || 'Ma Maison')}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Georgia, 'Times New Roman', serif; padding: 32px; color: #0f172a; }
    h1 { text-align: center; font-size: 22px; margin-bottom: 6px; }
    .subtitle { text-align: center; font-size: 12px; color: #64748b; margin-bottom: 28px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; }
    .card { border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 18px; text-align: center; page-break-inside: avoid; }
    .card h2 { font-size: 16px; margin-bottom: 10px; }
    .qr svg { width: 200px; height: 200px; }
    .url { font-family: monospace; font-size: 9px; color: #475569; margin-top: 8px; word-break: break-all; }
    .hint { font-size: 10px; color: #94a3b8; margin-top: 4px; font-style: italic; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(homeName || 'Ma Maison')} — Maison Consciente</h1>
  <p class="subtitle">Imprimez et collez chaque QR code dans sa pièce — les visiteurs scannent, la maison répond.</p>
  <div class="grid">${cards}</div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 350); };</script>
</body>
</html>`);
    win.document.close();
  }, [resolvedZones, homeName, scanUrl]);

  const handleCopyUrl = useCallback((zone: ResolvedZone) => {
    navigator.clipboard
      .writeText(`${window.location.origin}/scan/${zone.qrCode}`)
      .then(() => {
        setCopiedId(zone.id);
        setTimeout(() => setCopiedId(null), 2000);
        toast.success('Lien copié');
      })
      .catch(() => toast.error('Copie impossible'));
  }, []);

  /* ─── Terminer ─── */
  const handleFinish = useCallback(async () => {
    setFinishing(true);
    try {
      const householdId = user?.householdId;
      if (householdId) {
        await fetch('/api/onboarding/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            householdId,
            householdName: homeName.trim() || undefined,
            selectedModules: ['qr-zones'],
          }),
        }).catch(() => null);
      }
      try {
        window.localStorage.setItem('maellis-onboarding', 'done');
      } catch {
        // storage indisponible
      }
      toast.success('Configuration terminée — votre maison est consciente !');
      setView('dashboard');
    } finally {
      setFinishing(false);
    }
  }, [user, homeName, setView]);

  /* ─── Barre de progression ─── */
  const STEP_LABELS = ['Bienvenue', 'Pièces', 'Génération', 'QR codes'];

  const renderProgress = () => (
    <div className="mb-8">
      <div className="flex items-center gap-2 mb-3">
        {STEP_LABELS.map((label, i) => (
          <div key={label} className="flex items-center gap-2 flex-1 last:flex-none">
            <motion.div
              className="rounded-full h-1.5 flex-1 last:w-10"
              animate={{
                backgroundColor: i <= step ? 'var(--accent-primary)' : 'rgba(255,255,255,0.10)',
                scale: i === step ? 1 : 0.96,
              }}
              transition={{ duration: 0.35 }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          {STEP_LABELS[step]}
        </span>
        <span className="text-[10px] text-muted-foreground/60">
          {step + 1} / {TOTAL_STEPS}
        </span>
      </div>
    </div>
  );

  /* ═══ ÉTAPE 1 — Bienvenue ═══ */
  const renderStepWelcome = () => (
    <div className="space-y-6 text-center">
      <motion.div
        variants={fadeUp}
        custom={0}
        initial="hidden"
        animate="visible"
        className="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/25"
      >
        <Wand2 className="w-7 h-7 text-[var(--accent-primary)]" />
      </motion.div>

      <motion.div variants={fadeUp} custom={1} initial="hidden" animate="visible">
        <h2 className="text-2xl font-serif font-semibold text-foreground mb-2">
          Bienvenue{homeName ? ` dans ${homeName}` : ' dans votre maison'} !
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto">
          Configurons ensemble toutes vos pièces et générons leurs QR codes.
          Chaque pièce aura son propre code à coller au mur.
        </p>
      </motion.div>

      <motion.div variants={fadeUp} custom={2} initial="hidden" animate="visible" className="space-y-2 text-left">
        <label
          htmlFor="onboarding-home-name"
          className="text-xs font-medium text-muted-foreground uppercase tracking-wider"
        >
          Nom de votre logement
        </label>
        <div className="relative group">
          <Home className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50 transition-colors group-focus-within:text-[var(--accent-primary)]" />
          <Input
            id="onboarding-home-name"
            type="text"
            placeholder="Maison des Dupont, Appartement Lyon…"
            value={homeName}
            onChange={(e) => setHomeName(e.target.value)}
            className="h-11 pl-10 rounded-xl glass border-white/10 text-foreground placeholder:text-muted-foreground/40 focus:border-[var(--accent-primary)]/50 transition-all"
            autoFocus
          />
        </div>
        <p className="text-xs text-muted-foreground/60">Ce nom apparaîtra sur la page de scan de vos visiteurs.</p>
      </motion.div>

      <motion.div
        variants={fadeUp}
        custom={3}
        initial="hidden"
        animate="visible"
        className="flex items-center justify-between pt-2"
      >
        <button
          onClick={skipOnboarding}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Plus tard
        </button>
        <motion.div whileTap={{ scale: 0.97 }}>
          <Button
            onClick={goNext}
            className="h-11 px-6 rounded-xl bg-[var(--accent-primary)] text-[#04201c] hover:bg-[var(--accent-primary-light)] font-semibold text-sm border-0 shadow-[0_0_20px_var(--accent-primary-glow)] transition-all"
          >
            Configurer mes pièces
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );

  /* ═══ ÉTAPE 2 — Pièces ═══ */
  const renderStepRooms = () => (
    <div className="space-y-6">
      <motion.div variants={fadeUp} custom={0} initial="hidden" animate="visible" className="text-center">
        <h2 className="text-xl font-serif font-semibold text-foreground mb-1.5">
          Quelles pièces voulez-vous équiper ?
        </h2>
        <p className="text-sm text-muted-foreground">
          Sélectionnez les pièces de votre maison — une pièce = un QR code.
        </p>
      </motion.div>

      {/* Presets */}
      <motion.div
        variants={fadeUp}
        custom={1}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
      >
        {ROOM_PRESETS.map((preset) => {
          const key = preset.name.trim().toLowerCase();
          const selected = roomNames.has(key);
          const already = existingNames.has(key);
          const Icon = iconComponent(preset.icon);
          return (
            <button
              key={preset.name}
              onClick={() => togglePreset(preset)}
              disabled={already}
              className={`group relative flex flex-col items-center gap-2 p-3.5 rounded-xl border transition-all duration-300 min-h-[44px] ${
                already
                  ? 'border-white/[0.06] bg-white/[0.02] opacity-45 cursor-not-allowed'
                  : selected
                    ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/10 shadow-[0_0_16px_var(--accent-primary-glow)]'
                    : 'border-white/[0.08] glass hover:border-[var(--accent-primary)]/30 hover:bg-white/[0.04]'
              }`}
              aria-pressed={selected}
            >
              {selected && (
                <CheckCircle2 className="absolute top-2 right-2 w-4 h-4 text-[var(--accent-primary)]" />
              )}
              {already && (
                <span className="absolute top-1.5 right-2 text-[8px] uppercase tracking-wide text-muted-foreground/70 font-semibold">
                  Existant
                </span>
              )}
              <Icon
                className={`w-5 h-5 transition-colors ${selected ? 'text-[var(--accent-primary)]' : 'text-muted-foreground group-hover:text-foreground'}`}
              />
              <span className={`text-xs font-medium ${selected ? 'text-foreground' : 'text-muted-foreground'}`}>
                {preset.name}
              </span>
            </button>
          );
        })}
      </motion.div>

      {/* Pièce personnalisée */}
      <motion.div variants={fadeUp} custom={2} initial="hidden" animate="visible" className="space-y-3">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pièce personnalisée
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            type="text"
            placeholder="Nom de la pièce (ex : Atelier, Cave…)"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addCustomRoom();
            }}
            className="h-11 flex-1 rounded-xl glass border-white/10 text-foreground placeholder:text-muted-foreground/40 focus:border-[var(--accent-primary)]/50"
          />
          <Button
            onClick={addCustomRoom}
            className="h-11 px-5 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25 font-semibold text-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Ajouter
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CUSTOM_ICONS.map((item) => {
            const Icon = item.component;
            const active = customIcon === item.icon;
            return (
              <button
                key={item.icon}
                onClick={() => setCustomIcon(item.icon)}
                title={item.label}
                aria-label={`Icône ${item.label}`}
                className={`p-2.5 rounded-lg border transition-all ${
                  active
                    ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                    : 'border-white/[0.08] text-muted-foreground hover:text-foreground hover:border-white/20'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      </motion.div>

      {/* Liste des pièces sélectionnées */}
      <AnimatePresence>
        {rooms.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Vos pièces ({rooms.length})
              </span>
              <span className="text-[10px] text-muted-foreground/60">Modifiez les noms si besoin</span>
            </div>
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10">
              {rooms.map((room) => {
                const Icon = iconComponent(room.icon);
                return (
                  <motion.div
                    key={room.uid}
                    layout
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 12 }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl glass border-white/[0.08]"
                  >
                    <div
                      className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: `${paletteColor(room.color)}1f`, border: `1px solid ${paletteColor(room.color)}40` }}
                    >
                      <Icon className="w-4 h-4" style={{ color: paletteColor(room.color) }} />
                    </div>
                    <Input
                      type="text"
                      value={room.name}
                      onChange={(e) => renameRoom(room.uid, e.target.value)}
                      maxLength={50}
                      className="h-9 flex-1 rounded-lg glass border-white/[0.06] text-sm text-foreground focus:border-[var(--accent-primary)]/50"
                      aria-label={`Nom de la pièce ${room.name}`}
                    />
                    <button
                      onClick={() => removeRoom(room.uid)}
                      className="shrink-0 p-2 rounded-lg text-muted-foreground hover:text-[#fb7185] hover:bg-[#fb7185]/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
                      aria-label={`Retirer la pièce ${room.name}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {existingZones.length > 0 && (
        <motion.p
          variants={fadeUp}
          custom={3}
          initial="hidden"
          animate="visible"
          className="text-xs text-muted-foreground/70 flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          {existingZones.length} zone(s) existante(s) seront incluses dans la planche QR.
        </motion.p>
      )}

      <motion.div
        variants={fadeUp}
        custom={4}
        initial="hidden"
        animate="visible"
        className="flex items-center justify-between pt-2"
      >
        <button
          onClick={goBack}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour
        </button>
        <motion.div whileTap={{ scale: 0.97 }}>
          <Button
            onClick={goNext}
            disabled={rooms.length === 0 && existingZones.length === 0}
            className="h-11 px-6 rounded-xl bg-[var(--accent-primary)] text-[#04201c] hover:bg-[var(--accent-primary-light)] font-semibold text-sm border-0 shadow-[0_0_20px_var(--accent-primary-glow)] transition-all disabled:opacity-40"
          >
            <Sparkles className="w-4 h-4 mr-2" />
            {rooms.length > 0 ? `Générer ${rooms.length} QR code${rooms.length > 1 ? 's' : ''}` : 'Voir mes QR codes'}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );

  /* ═══ ÉTAPE 3 — Génération ═══ */
  const renderStepGenerating = () => (
    <div className="space-y-8 text-center py-6">
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="relative mx-auto w-24 h-24"
      >
        <motion.div
          className="absolute inset-0 rounded-full"
          style={{ background: 'radial-gradient(circle, var(--accent-primary-glow) 0%, transparent 70%)' }}
          animate={{ scale: [1, 1.15, 1], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 2, repeat: Infinity }}
        />
        <div className="absolute inset-3 rounded-2xl bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/30 flex items-center justify-center">
          <Loader2 className="w-9 h-9 text-[var(--accent-primary)] animate-spin" />
        </div>
      </motion.div>

      <div>
        <h2 className="text-xl font-serif font-semibold text-foreground mb-2">Génération en cours…</h2>
        <p className="text-sm text-muted-foreground">{progressLabel || 'Préparation de vos pièces…'}</p>
      </div>

      <div className="max-w-xs mx-auto">
        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-[var(--accent-primary-dark)] to-[var(--accent-primary-light)]"
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            style={{ boxShadow: '0 0 12px var(--accent-primary-glow-strong)' }}
          />
        </div>
        <p className="text-xs text-muted-foreground mt-2">{progress}%</p>
      </div>

      <p className="text-xs text-muted-foreground/60 max-w-xs mx-auto">
        Création des zones, des slugs QR uniques et des pages de scan contextuelles.
      </p>
    </div>
  );

  /* ═══ ÉTAPE 4 — Planche QR ═══ */
  const renderStepBoard = () => (
    <div className="space-y-5">
      <motion.div variants={fadeUp} custom={0} initial="hidden" animate="visible" className="text-center">
        <motion.div
          initial={{ scale: 0, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15 }}
          className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30"
        >
          <CheckCircle2 className="w-7 h-7 text-[var(--accent-primary)]" />
        </motion.div>
        <h2 className="text-xl font-serif font-semibold text-foreground mb-1.5">
          {resolvedZones.length} QR code{resolvedZones.length > 1 ? 's' : ''} prêt{resolvedZones.length > 1 ? 's' : ''} !
        </h2>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          Téléchargez ou imprimez chaque QR code, puis collez-le dans sa pièce.
        </p>
      </motion.div>

      {/* Actions globales */}
      <motion.div
        variants={fadeUp}
        custom={1}
        initial="hidden"
        animate="visible"
        className="flex flex-wrap justify-center gap-2"
      >
        <Button
          onClick={handleDownloadAll}
          disabled={busy}
          className="h-10 px-4 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25 text-sm font-medium"
        >
          {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
          Tout télécharger
        </Button>
        <Button
          onClick={handlePrint}
          disabled={busy}
          className="h-10 px-4 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25 text-sm font-medium"
        >
          <Printer className="w-4 h-4 mr-2" />
          Imprimer la planche
        </Button>
      </motion.div>

      {/* Grille QR */}
      <motion.div
        variants={fadeUp}
        custom={2}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[46vh] overflow-y-auto pr-1.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10"
      >
        {resolvedZones.map((zone) => {
          const Icon = iconComponent(zone.icon);
          const colorHex = paletteColor(zone.color);
          return (
            <motion.div
              key={zone.id}
              layout
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-xl glass border-white/[0.08] p-4 flex flex-col gap-3"
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${colorHex}1f`, border: `1px solid ${colorHex}40` }}
                >
                  <Icon className="w-4 h-4" style={{ color: colorHex }} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground truncate">{zone.name}</p>
                  <p className="text-[10px] text-muted-foreground/60 truncate font-mono">{zone.qrCode}</p>
                </div>
                {zone.isNew && (
                  <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] border border-[var(--accent-primary)]/30">
                    Nouveau
                  </span>
                )}
              </div>

              <div className="flex justify-center">
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 200, damping: 18 }}
                  className="p-3 rounded-xl bg-white shadow-[0_4px_16px_rgba(0,0,0,0.25)]"
                >
                  <QRCode
                    id={`onb-qr-${zone.id}`}
                    value={scanUrl(zone.qrCode)}
                    size={128}
                    bgColor="#ffffff"
                    fgColor="#04201c"
                    level="H"
                  />
                </motion.div>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  onClick={() => handleDownloadPng(zone)}
                  variant="ghost"
                  className="h-9 flex-1 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-white/[0.05]"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  PNG
                </Button>
                <Button
                  onClick={() => handleCopyUrl(zone)}
                  variant="ghost"
                  className="h-9 flex-1 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-white/[0.05]"
                  aria-label={`Copier le lien de ${zone.name}`}
                >
                  {copiedId === zone.id ? (
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-[#34d399]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Lien
                </Button>
                <Button
                  onClick={() => window.open(scanUrl(zone.qrCode), '_blank')}
                  variant="ghost"
                  className="h-9 flex-1 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-white/[0.05]"
                  aria-label={`Ouvrir la page scan de ${zone.name}`}
                >
                  <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                  Tester
                </Button>
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Astuce scan */}
      <motion.div
        variants={fadeUp}
        custom={3}
        initial="hidden"
        animate="visible"
        className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--accent-primary)]/[0.07] border border-[var(--accent-primary)]/20"
      >
        <ScanLine className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground leading-relaxed">
          Vos visiteurs scannent le QR avec l&apos;appareil photo : la page de scan affiche la pièce,
          une suggestion contextuelle et la météo — même sans compte.
        </p>
      </motion.div>

      <motion.div
        variants={fadeUp}
        custom={4}
        initial="hidden"
        animate="visible"
        className="flex items-center justify-between pt-1"
      >
        <button
          onClick={goBack}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour
        </button>
        <motion.div whileTap={{ scale: 0.97 }}>
          <Button
            onClick={handleFinish}
            disabled={finishing}
            className="h-11 px-7 rounded-xl bg-[var(--accent-primary)] text-[#04201c] hover:bg-[var(--accent-primary-light)] font-semibold text-sm border-0 shadow-[0_0_20px_var(--accent-primary-glow)] transition-all"
          >
            {finishing ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <QrCode className="w-4 h-4 mr-2" />
            )}
            Terminer
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );

  /* ─── Rendu global ─── */
  return (
    <div className="relative min-h-[calc(100vh-140px)] flex items-start justify-center py-6 px-4 overflow-hidden">
      {/* Halo ambiant */}
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[560px] h-[420px] rounded-full pointer-events-none opacity-[0.07]"
        style={{ background: 'radial-gradient(circle, var(--accent-primary) 0%, transparent 70%)' }}
      />

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-2xl"
      >
        <div className="rounded-2xl glass-strong border-white/[0.08] shadow-2xl shadow-black/40 p-6 sm:p-8">
          {/* En-tête */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-primary)]/12 border border-[var(--accent-primary)]/25 flex items-center justify-center">
                <ScanLine className="w-4 h-4 text-[var(--accent-primary)]" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">
                  Configuration guidée
                </p>
                <p className="text-xs font-medium text-foreground">Pièces & QR Codes</p>
              </div>
            </div>
            <button
              onClick={skipOnboarding}
              className="text-xs text-muted-foreground/60 hover:text-muted-foreground transition-colors p-2"
              aria-label="Fermer l'assistant"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {renderProgress()}

          <div className="min-h-[380px] flex items-start justify-center">
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={step}
                custom={direction}
                variants={stepVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="w-full"
              >
                {step === 0 && renderStepWelcome()}
                {step === 1 && renderStepRooms()}
                {step === 2 && renderStepGenerating()}
                {step === 3 && renderStepBoard()}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="text-center text-[11px] text-muted-foreground/40 mt-5"
        >
          Maison Consciente — une maison qui répond à chaque scan
        </motion.p>
      </motion.div>
    </div>
  );
}
