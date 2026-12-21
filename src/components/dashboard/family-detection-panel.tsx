'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BellRing,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileDown,
  Fingerprint,
  ImagePlus,
  Info,
  Loader2,
  LogIn,
  QrCode,
  RefreshCw,
  Save,
  ScrollText,
  Soup,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════════
   MAISON CONSCIENTE — Family Detection Panel (Task A-5)
   Détection Famille par QR + Menu de la semaine.
   4 onglets : Membres & habitudes · Journal d'activité ·
   Statistiques · Menu de la semaine.
   Front-end client uniquement — fetch vers les routes /api/...
   ═══════════════════════════════════════════════════════════ */

/* ── Types ── */

interface MemberListItem {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  isActive: boolean;
  status: string;
}

interface PatternAnalysis {
  weekdayReturn: string | null;
  weekendReturn: string | null;
  frequentRooms: string[];
  scanFrequency: number;
  daysAnalyzed: number;
  totalScans: number;
}

interface TypicalPatterns {
  weekdays: { returnHome?: string | null; leaveHome?: string | null };
  weekends: { returnHome?: string | null; leaveHome?: string | null };
}

interface AlertThresholds {
  lateReturnMin: number;
  noScanHours: number;
  noCheckInHours: number;
  childCheckInBy: string;
}

interface RecentScan {
  id: string;
  zoneName: string;
  source: string;
  message: string;
  createdAt: string;
}

interface MemberPatternsData {
  analysis: PatternAnalysis;
  typicalPatterns: TypicalPatterns;
  alertThresholds: AlertThresholds;
  hasQrToken: boolean;
  recentScans: RecentScan[];
  email?: string | null;
  notifyMode?: 'all' | 'summary' | 'none';
}

interface PatchPatternsResponse {
  typicalPatterns: TypicalPatterns;
  alertThresholds: AlertThresholds;
  hasQrToken: boolean;
  email?: string | null;
  notifyMode?: 'all' | 'summary' | 'none';
}

interface QrData {
  token: string;
  svg: string;
}

interface JournalScan {
  id: string;
  memberName: string;
  memberColor: string;
  zoneName: string;
  source: string;
  message: string;
  createdAt: string;
}

interface ZoneItem {
  id: string;
  name: string;
}

interface StatsData {
  scansPerZone: { zoneName: string; count: number; avgMinutesInRoom: number | null }[];
  peakHours: { hour: number; count: number }[];
  totalScans: number;
  uniqueDays: number;
}

interface MenuCell {
  id: string | null;
  dishName: string | null;
  mealTime: string;
  notes: string | null;
  isReady: boolean;
}

interface MenuGridRow {
  dayOfWeek: number;
  dayName: string;
  lunch: MenuCell | null;
  dinner: MenuCell | null;
}

interface WeeklyMenuData {
  days: string[];
  grid: MenuGridRow[];
}

interface MenuSlotToday {
  dishName: string;
  mealTime: string;
  isReady: boolean;
  notes: string | null;
}

interface MenuTodayData {
  menu: { dayOfWeek: number; lunch: MenuSlotToday | null; dinner: MenuSlotToday | null };
}

interface FamilyAlertRow {
  type: string;
  memberName: string;
  severity: 'warning' | 'urgent';
  message: string;
}

interface AlertCheckData {
  alerts: FamilyAlertRow[];
  checked: number;
}

type MealType = 'lunch' | 'dinner';

interface SlotDraft {
  dishName: string;
  mealTime: string;
  notes: string;
}

interface Feedback {
  kind: 'ok' | 'err';
  text: string;
}

interface TabProps {
  members: MemberListItem[];
  onSessionExpired: () => void;
}

/* ── Constants ── */

const TEAL = '#00e5d0';
const CORAL = '#ff6b4a';
const TAKE = 50;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const DEFAULT_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

const ROLE_LABELS: Record<string, string> = {
  Parent: 'Parent',
  Child: 'Enfant',
  Elderly: 'Personne âgée',
  Other: 'Autre',
};

const ALERT_TYPE_LABELS: Record<string, string> = {
  child_no_checkin: 'Check-in enfant',
  no_scan_too_long: 'Aucun scan',
  absence_prolonged: 'Absence prolongée',
  late_return: 'Retour tardif',
};

/* ── Fetch helpers (contrat d'erreurs { success: false, error } / 401) ── */

class ApiError extends Error {}

class SessionExpiredError extends Error {}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError('Erreur de connexion au serveur');
  }
  if (res.status === 401) throw new SessionExpiredError();
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) throw new ApiError('Réponse invalide du serveur');
  }
  const payload = (data ?? {}) as { success?: boolean; error?: string };
  if (!res.ok || payload.success === false) {
    throw new ApiError(payload.error || 'Erreur lors de la requête');
  }
  return data as T;
}

function handleFetchError(err: unknown, onSessionExpired: () => void): string {
  if (err instanceof SessionExpiredError) {
    onSessionExpired();
    return 'Session expirée — reconnectez-vous';
  }
  if (err instanceof ApiError) return err.message;
  return 'Erreur de connexion au serveur';
}

/* ── Formatting helpers ── */

function formatDateTimeFr(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRelativeFr(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return "à l'instant";
  if (diffMin < 60) return `il y a ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `il y a ${diffHr}h`;
  return `il y a ${Math.floor(diffHr / 24)}j`;
}

function sourceLabel(source: string): string {
  return source === 'qr_personnel' ? 'QR perso' : 'Avatar';
}

function formatFrequency(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function slotKey(dayOfWeek: number, mealType: MealType): string {
  return `${dayOfWeek}-${mealType}`;
}

function formatAvgMinutes(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  const m = Math.round(value);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(m % 60).padStart(2, '0')}`;
}

/* ── Animation variants ── */

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
};

const slideDown = {
  initial: { opacity: 0, height: 0 },
  animate: {
    opacity: 1,
    height: 'auto',
    transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
  exit: {
    opacity: 0,
    height: 0,
    transition: { duration: 0.2 },
  },
};

/* ── Shared inline feedback ── */

function InlineFeedback({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  const ok = feedback.kind === 'ok';
  return (
    <p
      role="status"
      className={cn(
        'flex items-center gap-1.5 text-xs',
        ok ? 'text-emerald-400' : 'text-[#ff6b4a]',
      )}
    >
      {ok ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      )}
      {feedback.text}
    </p>
  );
}

function TabLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center py-12">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin" style={{ color: TEAL }} />
        <p className="text-sm text-muted-foreground/70">{label}</p>
      </div>
    </div>
  );
}

function TabError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-[#ff6b4a]/20 bg-[#ff6b4a]/[0.05] p-4 text-center">
      <AlertTriangle className="w-6 h-6 mx-auto mb-2" style={{ color: CORAL }} />
      <p className="text-sm text-[#ff6b4a] mb-3">{message}</p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onRetry}
        className="text-muted-foreground hover:text-foreground hover:bg-muted/60 min-h-[44px]"
      >
        <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
        Réessayer
      </Button>
    </div>
  );
}

const inputTeal =
  'focus-visible:border-[#00e5d0]/50 focus-visible:ring-[#00e5d0]/20 border-border bg-card/60';

/* ═══════════════════════════════════════════════════════════
   ONGLET 1 — Membres & habitudes
   ═══════════════════════════════════════════════════════════ */

interface HabitsDraft {
  weekdayReturnHome: string;
  weekdayLeaveHome: string;
  weekendReturnHome: string;
  weekendLeaveHome: string;
}

interface ThresholdsDraft {
  lateReturnMin: string;
  noScanHours: string;
  noCheckInHours: string;
  childCheckInBy: string;
}

function MemberAvatar({
  name,
  color,
  className,
  avatarUrl,
  imgKey,
  onPhotoStatus,
}: {
  name: string;
  color: string;
  className?: string;
  /** Photo réelle du membre (endpoint /api/family-members/<id>/avatar) —
      repli automatique sur l'initiale si absente ou illisible. */
  avatarUrl?: string | null;
  /** Change de clé pour recharger l'image après upload/suppression. */
  imgKey?: number;
  /** Remonte l'état de la photo (chargée → true, échec → false). */
  onPhotoStatus?: (ok: boolean) => void;
}) {
  const showPhoto = Boolean(avatarUrl);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative flex w-11 h-11 rounded-full items-center justify-center text-base font-semibold shrink-0 border border-border overflow-hidden',
        className,
      )}
      style={{ backgroundColor: `${color}30`, color }}
    >
      {/* Initiale toujours rendue (couche de fond) : visible si la photo
          est absente (404) ou masquée après une erreur de chargement */}
      {name.charAt(0).toUpperCase()}
      {showPhoto && avatarUrl ? (
        <img
          key={`${avatarUrl}#${imgKey ?? 0}`}
          src={avatarUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onLoad={(e) => {
            e.currentTarget.style.display = '';
            onPhotoStatus?.(true);
          }}
          onError={(e) => {
            /* 404 ou image illisible → masque l'img, l'initiale dessous apparaît */
            e.currentTarget.style.display = 'none';
            onPhotoStatus?.(false);
          }}
        />
      ) : null}
    </span>
  );
}

function MembersHabitsTab({ members, onSessionExpired }: TabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [data, setData] = useState<MemberPatternsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);

  /* Formulaire d'édition */
  const [habits, setHabits] = useState<HabitsDraft>({
    weekdayReturnHome: '',
    weekdayLeaveHome: '',
    weekendReturnHome: '',
    weekendLeaveHome: '',
  });
  const [thresholds, setThresholds] = useState<ThresholdsDraft>({
    lateReturnMin: '120',
    noScanHours: '3',
    noCheckInHours: '24',
    childCheckInBy: '17:30',
  });
  /* Email du membre + réception des emails du foyer (SaaS) */
  const [notify, setNotify] = useState<{ email: string; mode: 'all' | 'summary' | 'none' }>({
    email: '',
    mode: 'none',
  });
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<Feedback | null>(null);

  /* QR personnel */
  const [qr, setQr] = useState<QrData | null>(null);
  const [qrShown, setQrShown] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  /* Photo du membre sur le badge QR (endpoint avatar, upload compressé) */
  const [photoVersion, setPhotoVersion] = useState(0);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const selectedMember = members.find((m) => m.id === selectedId) ?? null;

  /* Sélection automatique du premier membre */
  useEffect(() => {
    if (members.length === 0) return;
    if (!selectedId || !members.some((m) => m.id === selectedId)) {
      setSelectedId(members[0].id);
    }
  }, [members, selectedId]);

  const loadPatterns = useCallback(
    async (reanalyze: boolean) => {
      if (!selectedId) return;
      setLoading(true);
      setLoadError(null);
      if (reanalyze) setDetecting(true);
      try {
        const d = await apiFetch<MemberPatternsData>(
          `/api/family/patterns/${encodeURIComponent(selectedId)}`,
        );
        setData(d);
        if (reanalyze) toast.success('Analyse des habitudes terminée');
      } catch (err) {
        setLoadError(handleFetchError(err, onSessionExpired));
        if (reanalyze) toast.error('Analyse impossible');
      } finally {
        setLoading(false);
        setDetecting(false);
      }
    },
    [selectedId, onSessionExpired],
  );

  /* (Re)charge les patterns à chaque changement de membre */
  useEffect(() => {
    setData(null);
    setQr(null);
    setQrShown(false);
    setConfirmRegen(false);
    setSaveFeedback(null);
    setHasPhoto(false);
    setPhotoVersion((v) => v + 1);
    void loadPatterns(false);
  }, [loadPatterns]);

  /* Synchronise le formulaire avec les données reçues */
  useEffect(() => {
    if (!data) return;
    const tp = data.typicalPatterns;
    setHabits({
      weekdayReturnHome: tp.weekdays?.returnHome ?? '',
      weekdayLeaveHome: tp.weekdays?.leaveHome ?? '',
      weekendReturnHome: tp.weekends?.returnHome ?? '',
      weekendLeaveHome: tp.weekends?.leaveHome ?? '',
    });
    const th = data.alertThresholds;
    setThresholds({
      lateReturnMin: String(th.lateReturnMin ?? 120),
      noScanHours: String(th.noScanHours ?? 3),
      noCheckInHours: String(th.noCheckInHours ?? 24),
      childCheckInBy: th.childCheckInBy || '17:30',
    });
    setNotify({ email: data.email ?? '', mode: data.notifyMode ?? 'none' });
  }, [data]);

  const handleSave = useCallback(async () => {
    if (!selectedId) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const body = {
        typicalPatterns: {
          weekdays: {
            returnHome: habits.weekdayReturnHome || null,
            leaveHome: habits.weekdayLeaveHome || null,
          },
          weekends: {
            returnHome: habits.weekendReturnHome || null,
            leaveHome: habits.weekendLeaveHome || null,
          },
        },
        alertThresholds: {
          lateReturnMin: clampInt(thresholds.lateReturnMin, 15, 720, 120),
          noScanHours: clampInt(thresholds.noScanHours, 1, 12, 3),
          noCheckInHours: clampInt(thresholds.noCheckInHours, 6, 72, 24),
          childCheckInBy: TIME_RE.test(thresholds.childCheckInBy)
            ? thresholds.childCheckInBy
            : '17:30',
        },
        email: notify.email.trim(),
        notifyMode: notify.mode,
      };
      const res = await apiFetch<PatchPatternsResponse>(
        `/api/family/patterns/${encodeURIComponent(selectedId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              typicalPatterns: res.typicalPatterns,
              alertThresholds: res.alertThresholds,
              hasQrToken: res.hasQrToken,
              email: res.email ?? null,
              notifyMode: res.notifyMode ?? 'none',
            }
          : prev,
      );
      setSaveFeedback({ kind: 'ok', text: 'Habitudes, seuils et email enregistrés.' });
      toast.success('Habitudes enregistrées');
    } catch (err) {
      setSaveFeedback({ kind: 'err', text: handleFetchError(err, onSessionExpired) });
    } finally {
      setSaving(false);
    }
  }, [selectedId, habits, thresholds, notify, onSessionExpired]);

  const loadQr = useCallback(async () => {
    if (!selectedId) return;
    setQrLoading(true);
    try {
      const q = await apiFetch<QrData>(
        `/api/family/member-qr?memberId=${encodeURIComponent(selectedId)}`,
      );
      setQr(q);
      setQrShown(true);
      setData((prev) => (prev ? { ...prev, hasQrToken: true } : prev));
    } catch (err) {
      toast.error(handleFetchError(err, onSessionExpired));
    } finally {
      setQrLoading(false);
    }
  }, [selectedId, onSessionExpired]);

  const regenerateQr = useCallback(async () => {
    if (!selectedId) return;
    setQrLoading(true);
    try {
      const q = await apiFetch<QrData>('/api/family/member-qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: selectedId }),
      });
      setQr(q);
      setQrShown(true);
      setConfirmRegen(false);
      toast.success('QR régénéré — l\u2019ancien code n\u2019est plus valide');
    } catch (err) {
      toast.error(handleFetchError(err, onSessionExpired));
    } finally {
      setQrLoading(false);
    }
  }, [selectedId, onSessionExpired]);

  /* ── Photo du badge : recadrage carré 256px côté client puis POST avatar ── */
  const pickPhoto = useCallback(
    async (file: File | undefined) => {
      if (!selectedId || !file) return;
      setPhotoBusy(true);
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('read'));
          reader.readAsDataURL(file);
        });
        const img = document.createElement('img');
        img.src = dataUrl;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas');
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
        const out = canvas.toDataURL('image/jpeg', 0.85);
        const res = await apiFetch<{ success: boolean }>(
          `/api/family-members/${encodeURIComponent(selectedId)}/avatar`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataBase64: out, mimeType: 'image/jpeg' }),
          },
        );
        if (!res.success) throw new Error('save');
        setPhotoVersion((v) => v + 1);
        toast.success('Photo enregistrée — visible sur le QR et à l\u2019identification');
      } catch (err) {
        if (err instanceof Error && err.message === 'read') {
          toast.error('Fichier illisible');
        } else {
          toast.error(handleFetchError(err, onSessionExpired));
        }
      } finally {
        setPhotoBusy(false);
      }
    },
    [selectedId, onSessionExpired],
  );

  const removePhoto = useCallback(async () => {
    if (!selectedId) return;
    setPhotoBusy(true);
    try {
      await apiFetch(`/api/family-members/${encodeURIComponent(selectedId)}/avatar`, {
        method: 'DELETE',
      });
      setHasPhoto(false);
      setPhotoVersion((v) => v + 1);
      toast.success('Photo retirée');
    } catch (err) {
      toast.error(handleFetchError(err, onSessionExpired));
    } finally {
      setPhotoBusy(false);
    }
  }, [selectedId, onSessionExpired]);

  /* ── Render ── */

  if (members.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-muted/30 p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-muted/60 flex items-center justify-center mx-auto mb-3">
          <Users className="w-5 h-5 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-semibold text-muted-foreground mb-1">Aucun membre</p>
        <p className="text-xs text-muted-foreground/60">
          Ajoutez d'abord des membres via la section « Membres de la famille » ci-dessus.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sélecteur de membre */}
      <div role="group" aria-label="Choisir un membre de la famille" className="flex flex-wrap gap-2">
        {members.map((m) => {
          const active = m.id === selectedId;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedId(m.id)}
              title={m.isActive ? m.name : `${m.name} (inactif)`}
              className={cn(
                'flex items-center gap-2.5 min-h-[44px] rounded-xl border px-3 py-1.5 transition-all duration-200',
                active
                  ? 'border-[#00e5d0]/50 bg-[#00e5d0]/10 shadow-[0_0_12px_rgba(0,229,208,0.15)]'
                  : 'border-border bg-muted/40 hover:border-[#00e5d0]/30 hover:bg-muted/60',
                !m.isActive && 'opacity-60',
              )}
            >
              <MemberAvatar
                name={m.name}
                color={m.avatarColor}
                avatarUrl={`/api/family-members/${m.id}/avatar`}
                className="w-8 h-8 text-sm"
              />
              <span className="flex flex-col items-start">
                <span
                  className={cn(
                    'text-xs font-semibold',
                    active ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {m.name}
                </span>
                <span className="text-[10px] text-muted-foreground/60">
                  {ROLE_LABELS[m.role] || m.role}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {loading && !data && <TabLoading label="Analyse des habitudes en cours..." />}

      {loadError && data === null && (
        <TabError message={loadError} onRetry={() => void loadPatterns(false)} />
      )}

      {selectedMember && data && (
        <div className="space-y-4">
          {/* ── Résumé des habitudes détectées ── */}
          <div className="rounded-xl border border-[#00e5d0]/20 bg-[#00e5d0]/[0.04] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00e5d0] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                Habitudes détectées — {selectedMember.name}
              </h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void loadPatterns(true)}
                disabled={detecting}
                className="text-[#00e5d0] hover:bg-[#00e5d0]/10 text-xs h-9 min-h-[36px] px-3"
                aria-label={`Relancer l'analyse des habitudes de ${selectedMember.name}`}
              >
                <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', detecting && 'animate-spin')} />
                {detecting ? 'Analyse...' : 'Détecter les habitudes'}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-3 py-2.5">
                <Clock className="w-3.5 h-3.5 text-[#00e5d0] shrink-0" />
                <span className="text-muted-foreground">
                  Retour habituel (semaine) :
                  <span className="font-semibold text-foreground ml-1">
                    {data.analysis.weekdayReturn ?? '—'}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-3 py-2.5">
                <Clock className="w-3.5 h-3.5 text-[#00e5d0] shrink-0" />
                <span className="text-muted-foreground">
                  (week-end) :
                  <span className="font-semibold text-foreground ml-1">
                    {data.analysis.weekendReturn ?? '—'}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-3 py-2.5 sm:col-span-2">
                <ScrollText className="w-3.5 h-3.5 text-[#00e5d0] shrink-0" />
                <span className="text-muted-foreground">Pièces fréquentes :</span>
                {data.analysis.frequentRooms.length > 0 ? (
                  <span className="flex flex-wrap gap-1.5">
                    {data.analysis.frequentRooms.slice(0, 5).map((room) => (
                      <Badge
                        key={room}
                        variant="outline"
                        className="text-[10px] px-2 py-0 rounded-full border-[#00e5d0]/25 text-[#00e5d0] bg-[#00e5d0]/10"
                      >
                        {room}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <span className="text-foreground/70 font-medium">—</span>
                )}
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-muted/40 border border-border px-3 py-2.5 sm:col-span-2">
                <CalendarCheck className="w-3.5 h-3.5 text-[#00e5d0] shrink-0" />
                <span className="text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {formatFrequency(data.analysis.scanFrequency)} scans/jour
                  </span>{' '}
                  (analyse de {data.analysis.daysAnalyzed} jours ·{' '}
                  {data.analysis.totalScans} scans au total)
                </span>
              </div>
            </div>
          </div>

          {/* ── Formulaire d'édition ── */}
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" style={{ color: TEAL }} />
              Patterns manuels & seuils d'alerte
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
              {/* Semaine */}
              <div className="space-y-3">
                <p className="text-[11px] font-semibold text-[#00e5d0]">Semaine (lun → ven)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="fd-wd-return" className="text-[11px] text-muted-foreground">
                      Retour maison
                    </Label>
                    <Input
                      id="fd-wd-return"
                      type="time"
                      value={habits.weekdayReturnHome}
                      onChange={(e) =>
                        setHabits((p) => ({ ...p, weekdayReturnHome: e.target.value }))
                      }
                      className={cn('mt-1 h-10 text-sm', inputTeal)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="fd-wd-leave" className="text-[11px] text-muted-foreground">
                      Départ maison
                    </Label>
                    <Input
                      id="fd-wd-leave"
                      type="time"
                      value={habits.weekdayLeaveHome}
                      onChange={(e) =>
                        setHabits((p) => ({ ...p, weekdayLeaveHome: e.target.value }))
                      }
                      className={cn('mt-1 h-10 text-sm', inputTeal)}
                    />
                  </div>
                </div>
              </div>

              {/* Week-end */}
              <div className="space-y-3">
                <p className="text-[11px] font-semibold text-[#00e5d0]">Week-end (sam → dim)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="fd-we-return" className="text-[11px] text-muted-foreground">
                      Retour maison
                    </Label>
                    <Input
                      id="fd-we-return"
                      type="time"
                      value={habits.weekendReturnHome}
                      onChange={(e) =>
                        setHabits((p) => ({ ...p, weekendReturnHome: e.target.value }))
                      }
                      className={cn('mt-1 h-10 text-sm', inputTeal)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="fd-we-leave" className="text-[11px] text-muted-foreground">
                      Départ maison
                    </Label>
                    <Input
                      id="fd-we-leave"
                      type="time"
                      value={habits.weekendLeaveHome}
                      onChange={(e) =>
                        setHabits((p) => ({ ...p, weekendLeaveHome: e.target.value }))
                      }
                      className={cn('mt-1 h-10 text-sm', inputTeal)}
                    />
                  </div>
                </div>
              </div>
            </div>

            <Separator className="my-4 opacity-60" />

            {/* Seuils d'alerte */}
            <p className="text-[11px] font-semibold text-[#ff6b4a] mb-3">Seuils d'alerte</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <Label htmlFor="fd-th-late" className="text-[11px] text-muted-foreground">
                  Retard toléré (min)
                </Label>
                <Input
                  id="fd-th-late"
                  type="number"
                  min={15}
                  max={720}
                  step={5}
                  inputMode="numeric"
                  value={thresholds.lateReturnMin}
                  onChange={(e) => setThresholds((p) => ({ ...p, lateReturnMin: e.target.value }))}
                  className={cn('mt-1 h-10 text-sm', inputTeal)}
                />
              </div>
              <div>
                <Label htmlFor="fd-th-noscan" className="text-[11px] text-muted-foreground">
                  Sans scan (h)
                </Label>
                <Input
                  id="fd-th-noscan"
                  type="number"
                  min={1}
                  max={12}
                  inputMode="numeric"
                  value={thresholds.noScanHours}
                  onChange={(e) => setThresholds((p) => ({ ...p, noScanHours: e.target.value }))}
                  className={cn('mt-1 h-10 text-sm', inputTeal)}
                />
              </div>
              <div>
                <Label htmlFor="fd-th-nocheckin" className="text-[11px] text-muted-foreground">
                  Sans check-in (h)
                </Label>
                <Input
                  id="fd-th-nocheckin"
                  type="number"
                  min={6}
                  max={72}
                  inputMode="numeric"
                  value={thresholds.noCheckInHours}
                  onChange={(e) => setThresholds((p) => ({ ...p, noCheckInHours: e.target.value }))}
                  className={cn('mt-1 h-10 text-sm', inputTeal)}
                />
              </div>
              <div>
                <Label htmlFor="fd-th-child" className="text-[11px] text-muted-foreground">
                  Check-in enfant avant
                </Label>
                <Input
                  id="fd-th-child"
                  type="time"
                  value={thresholds.childCheckInBy}
                  onChange={(e) => setThresholds((p) => ({ ...p, childCheckInBy: e.target.value }))}
                  className={cn('mt-1 h-10 text-sm', inputTeal)}
                />
              </div>
            </div>

            <Separator className="my-4 opacity-60" />

            {/* Email du membre + réception des emails du foyer (SaaS) */}
            <p className="text-[11px] font-semibold text-[#d4a853] mb-3">
              Email & notifications du foyer
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="fd-email" className="text-[11px] text-muted-foreground">
                  Email de {selectedMember.name}
                </Label>
                <Input
                  id="fd-email"
                  type="email"
                  inputMode="email"
                  placeholder="prenom@exemple.com"
                  value={notify.email}
                  onChange={(e) => setNotify((p) => ({ ...p, email: e.target.value }))}
                  className={cn('mt-1 h-10 text-sm', inputTeal)}
                />
              </div>
              <div>
                <Label htmlFor="fd-notify-mode" className="text-[11px] text-muted-foreground">
                  Réception des emails du foyer
                </Label>
                <select
                  id="fd-notify-mode"
                  value={notify.mode}
                  onChange={(e) =>
                    setNotify((p) => ({
                      ...p,
                      mode: e.target.value as 'all' | 'summary' | 'none',
                    }))
                  }
                  className={cn(
                    'mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm',
                    inputTeal,
                  )}
                >
                  <option value="all">Reçoit tout — alertes + événements immédiats</option>
                  <option value="summary">Résumé uniquement — le résumé du soir</option>
                  <option value="none">Rien — aucun email</option>
                </select>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground/70">
              Configurez le serveur d'envoi dans Paramètres → Emails. Urgences (panique, retards) envoyées
              immédiatement au propriétaire et aux membres « Reçoit tout ».
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="min-h-[44px] bg-gradient-to-r from-[#00e5d0] to-[#0dd3c2] text-[#04201c] hover:opacity-90 font-semibold text-sm"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : (
                  <Save className="w-4 h-4 mr-1.5" />
                )}
                Enregistrer
              </Button>
              <InlineFeedback feedback={saveFeedback} />
            </div>
          </div>

          {/* ── QR personnel ── */}
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" style={{ color: TEAL }} />
              QR personnel
            </h3>

            {/* Bandeau identité : la photo du membre s'affiche sur le badge QR
                imprimé et sur la page d'identification /m/<token> */}
            <div className="flex items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-3 mb-3">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void pickPhoto(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={photoBusy}
                title={hasPhoto ? 'Changer la photo' : 'Ajouter une photo'}
                aria-label={`Photo de ${selectedMember.name} — cliquer pour ${hasPhoto ? 'changer' : 'ajouter'}`}
                className="group relative rounded-full shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00e5d0]/60"
              >
                <MemberAvatar
                  name={selectedMember.name}
                  color={selectedMember.avatarColor}
                  avatarUrl={`/api/family-members/${selectedMember.id}/avatar?v=${photoVersion}`}
                  imgKey={photoVersion}
                  onPhotoStatus={setHasPhoto}
                  className="w-14 h-14 text-lg"
                />
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#00e5d0] text-[#04201c] shadow-md group-hover:scale-110 transition-transform">
                  {photoBusy ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3 h-3" />
                  )}
                </span>
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">
                  {selectedMember.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {ROLE_LABELS[selectedMember.role] || selectedMember.role}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={photoBusy}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[#00e5d0]/30 bg-[#00e5d0]/[0.06] px-2.5 text-[11px] font-semibold text-[#00e5d0] hover:bg-[#00e5d0]/15 transition-colors disabled:opacity-50"
                  >
                    <ImagePlus className="w-3 h-3" />
                    {hasPhoto ? 'Changer la photo' : 'Ajouter une photo'}
                  </button>
                  {hasPhoto && (
                    <button
                      type="button"
                      onClick={() => void removePhoto()}
                      disabled={photoBusy}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[#ff6b4a]/25 bg-[#ff6b4a]/[0.05] px-2.5 text-[11px] font-semibold text-[#ff6b4a] hover:bg-[#ff6b4a]/15 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      Retirer
                    </button>
                  )}
                </div>
              </div>
            </div>

            {!qrShown ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <Button
                  type="button"
                  onClick={() => void loadQr()}
                  disabled={qrLoading}
                  variant="ghost"
                  className="min-h-[44px] text-[#00e5d0] hover:bg-[#00e5d0]/10 border border-[#00e5d0]/30 text-sm font-semibold"
                >
                  {qrLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <QrCode className="w-4 h-4 mr-1.5" />
                  )}
                  {data.hasQrToken ? 'Afficher le QR' : 'Générer et afficher le QR'}
                </Button>
                <p className="text-[11px] text-muted-foreground/60">
                  {data.hasQrToken
                    ? 'Un QR est déjà associé à ce membre.'
                    : 'Aucun QR pour l\u2019instant — la génération est automatique.'}
                </p>
              </div>
            ) : (
              <AnimatePresence>
                <motion.div
                  variants={slideDown}
                  initial="initial"
                  animate="animate"
                  className="space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    <div
                      role="img"
                      aria-label={`QR personnel de ${selectedMember.name}`}
                      className="w-[200px] h-[200px] rounded-2xl bg-white p-2.5 shrink-0 shadow-[0_0_24px_rgba(0,229,208,0.12)] [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: qr?.svg ?? '' }}
                    />
                    <div className="flex-1 min-w-0 space-y-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60 mb-1">
                          Token
                        </p>
                        <p className="text-[10px] font-mono break-all text-muted-foreground bg-muted/50 rounded-lg px-2.5 py-1.5 border border-border">
                          {qr?.token ?? '—'}
                        </p>
                      </div>
                      <div className="flex items-start gap-2 rounded-lg border border-[#00e5d0]/15 bg-[#00e5d0]/[0.04] px-3 py-2.5">
                        <Info className="w-3.5 h-3.5 text-[#00e5d0] shrink-0 mt-0.5" />
                        <p className="text-[11px] text-muted-foreground">
                          Imprimez ce QR et gardez-le dans le portefeuille. Il s'identifie au
                          portail de n'importe quelle pièce.
                        </p>
                      </div>
                      {!confirmRegen ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setConfirmRegen(true)}
                          disabled={qrLoading}
                          className="min-h-[44px] text-[#ff6b4a] hover:bg-[#ff6b4a]/10 border border-[#ff6b4a]/25 text-xs"
                        >
                          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                          Régénérer
                        </Button>
                      ) : (
                        <div className="rounded-lg border border-[#ff6b4a]/25 bg-[#ff6b4a]/[0.05] p-3">
                          <p className="text-xs text-[#ff6b4a] mb-2.5">
                            L'ancien QR cessera de fonctionner (impressions invalides). Confirmer ?
                          </p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              onClick={() => void regenerateQr()}
                              disabled={qrLoading}
                              size="sm"
                              className="min-h-[44px] bg-[#ff6b4a] text-white hover:bg-[#ff6b4a]/85 text-xs font-semibold"
                            >
                              {qrLoading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                              ) : null}
                              Confirmer
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmRegen(false)}
                              disabled={qrLoading}
                              className="min-h-[44px] text-muted-foreground hover:text-foreground hover:bg-muted/60 text-xs"
                            >
                              Annuler
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            )}
          </div>

          {/* ── Derniers scans du membre ── */}
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
              <ScanLineIcon />
              Derniers scans
            </h3>
            {data.recentScans.length === 0 ? (
              <p className="text-xs text-muted-foreground/60 py-2">
                Aucun scan enregistré pour ce membre.
              </p>
            ) : (
              <ul
                aria-label="Derniers scans du membre"
                className="max-h-48 overflow-y-auto scrollbar-luxe space-y-1.5 pr-1"
              >
                {data.recentScans.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center gap-2.5 rounded-lg bg-muted/40 border border-border px-3 py-2 text-xs"
                  >
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[9px] px-1.5 py-0 rounded-full shrink-0',
                        s.source === 'qr_personnel'
                          ? 'border-[#ff6b4a]/25 text-[#ff6b4a] bg-[#ff6b4a]/10'
                          : 'border-[#00e5d0]/25 text-[#00e5d0] bg-[#00e5d0]/10',
                      )}
                    >
                      {sourceLabel(s.source)}
                    </Badge>
                    <span className="font-semibold text-foreground/85 shrink-0">{s.zoneName}</span>
                    <span className="text-muted-foreground/70 truncate min-w-0 flex-1">
                      {s.message}
                    </span>
                    <span className="text-[10px] text-muted-foreground/50 shrink-0">
                      {formatRelativeFr(s.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ScanLineIcon() {
  return <QrCode className="w-3.5 h-3.5" style={{ color: TEAL }} />;
}

/* ═══════════════════════════════════════════════════════════
   ONGLET 2 — Journal d'activité
   ═══════════════════════════════════════════════════════════ */

function ActivityJournalTab({ members, onSessionExpired }: TabProps) {
  const [memberFilter, setMemberFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [zones, setZones] = useState<ZoneItem[]>([]);

  const [scans, setScans] = useState<JournalScan[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipRef = useRef(0);

  /* Liste des pièces pour le filtre (optionnel, échec silencieux) */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const d = await apiFetch<{ zones: ZoneItem[] }>('/api/zones');
        if (!cancelled) setZones(d.zones.map((z) => ({ id: z.id, name: z.name })));
      } catch {
        /* le filtre par pièce reste optionnel */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const buildUrl = useCallback(
    (reset: boolean) => {
      const params = new URLSearchParams();
      if (memberFilter !== 'all') params.set('memberId', memberFilter);
      if (zoneFilter !== 'all') params.set('zoneId', zoneFilter);
      if (fromDate) params.set('from', `${fromDate}T00:00:00`);
      if (toDate) params.set('to', `${toDate}T23:59:59`);
      params.set('take', String(TAKE));
      params.set('skip', String(reset ? 0 : skipRef.current));
      return `/api/family/scans?${params.toString()}`;
    },
    [memberFilter, zoneFilter, fromDate, toDate],
  );

  const load = useCallback(
    async (reset: boolean) => {
      if (reset) {
        skipRef.current = 0;
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);
      try {
        const d = await apiFetch<{ total: number; scans: JournalScan[] }>(buildUrl(reset));
        setTotal(d.total);
        setScans((prev) => (reset ? d.scans : [...prev, ...d.scans]));
        if (!reset) skipRef.current += d.scans.length;
      } catch (err) {
        setError(handleFetchError(err, onSessionExpired));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [buildUrl, onSessionExpired],
  );

  /* Recharge quand les filtres changent */
  useEffect(() => {
    void load(true);
  }, [load]);

  const hasMore = scans.length < total;

  return (
    <div className="space-y-4">
      {/* Filtres */}
      <div className="rounded-xl border border-border bg-muted/30 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div>
            <Label htmlFor="fd-journal-member" className="text-[11px] text-muted-foreground">
              Membre
            </Label>
            <Select value={memberFilter} onValueChange={setMemberFilter}>
              <SelectTrigger
                id="fd-journal-member"
                aria-label="Filtrer par membre"
                className={cn('mt-1 h-10 text-sm', inputTeal)}
              >
                <SelectValue placeholder="Tous les membres" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les membres</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="fd-journal-zone" className="text-[11px] text-muted-foreground">
              Pièce
            </Label>
            <Select value={zoneFilter} onValueChange={setZoneFilter}>
              <SelectTrigger
                id="fd-journal-zone"
                aria-label="Filtrer par pièce"
                className={cn('mt-1 h-10 text-sm', inputTeal)}
              >
                <SelectValue placeholder="Toutes les pièces" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les pièces</SelectItem>
                {zones.map((z) => (
                  <SelectItem key={z.id} value={z.id}>
                    {z.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="fd-journal-from" className="text-[11px] text-muted-foreground">
              Du
            </Label>
            <Input
              id="fd-journal-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={cn('mt-1 h-10 text-sm', inputTeal)}
            />
          </div>
          <div>
            <Label htmlFor="fd-journal-to" className="text-[11px] text-muted-foreground">
              Au
            </Label>
            <Input
              id="fd-journal-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={cn('mt-1 h-10 text-sm', inputTeal)}
            />
          </div>
        </div>
      </div>

      {/* Total + tableau */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <ScrollText className="w-3.5 h-3.5" style={{ color: TEAL }} />
          Journal d'activité
        </h3>
        <Badge
          variant="outline"
          className="text-[10px] px-2 py-1 rounded-full border-[#00e5d0]/25 text-[#00e5d0] bg-[#00e5d0]/10"
        >
          {total} scans au total
        </Badge>
      </div>

      {loading ? (
        <TabLoading label="Chargement du journal..." />
      ) : error ? (
        <TabError message={error} onRetry={() => void load(true)} />
      ) : scans.length === 0 ? (
        <div className="rounded-xl border border-border bg-muted/30 p-8 text-center">
          <ScrollText className="w-6 h-6 mx-auto mb-2 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            Aucun scan ne correspond à ces filtres.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="max-h-96 overflow-y-auto scrollbar-luxe">
            <Table>
              <TableHeader className="bg-card/95 backdrop-blur sticky top-0 z-10">
                <TableRow className="hover:bg-transparent border-border">
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                    Membre
                  </TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                    Pièce
                  </TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                    Source
                  </TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                    Message
                  </TableHead>
                  <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70 text-right">
                    Date
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scans.map((s) => (
                  <TableRow key={s.id} className="border-border hover:bg-muted/40">
                    <TableCell className="py-2.5">
                      <span className="flex items-center gap-2 min-w-[120px]">
                        <MemberAvatar
                          name={s.memberName}
                          color={s.memberColor}
                          className="w-7 h-7 text-xs"
                        />
                        <span className="text-xs font-medium text-foreground/85">
                          {s.memberName}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span className="text-xs text-foreground/75">{s.zoneName}</span>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[9px] px-1.5 py-0 rounded-full',
                          s.source === 'qr_personnel'
                            ? 'border-[#ff6b4a]/25 text-[#ff6b4a] bg-[#ff6b4a]/10'
                            : 'border-[#00e5d0]/25 text-[#00e5d0] bg-[#00e5d0]/10',
                        )}
                      >
                        {sourceLabel(s.source)}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-2.5 max-w-[220px] sm:max-w-[320px]">
                      <span className="text-xs text-muted-foreground truncate block">
                        {s.message}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <span className="text-[11px] text-muted-foreground/70 whitespace-nowrap">
                        {formatDateTimeFr(s.createdAt)}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Pagination simple */}
      {!loading && !error && hasMore && (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="ghost"
            onClick={() => void load(false)}
            disabled={loadingMore}
            className="min-h-[44px] text-[#00e5d0] hover:bg-[#00e5d0]/10 border border-[#00e5d0]/25 text-sm"
          >
            {loadingMore ? (
              <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-1.5" />
            )}
            Charger plus ({scans.length}/{total})
          </Button>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   ONGLET 3 — Statistiques
   ═══════════════════════════════════════════════════════════ */

function StatsTab({ onSessionExpired }: { onSessionExpired: () => void }) {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await apiFetch<StatsData>('/api/family/stats?days=30');
      setStats(d);
    } catch (err) {
      setError(handleFetchError(err, onSessionExpired));
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <TabLoading label="Calcul des statistiques..." />;
  if (error) return <TabError message={error} onRetry={() => void load()} />;
  if (!stats) return null;

  const maxHourCount = stats.peakHours.reduce((max, p) => Math.max(max, p.count), 0);
  const activeZones = stats.scansPerZone.length;

  const kpis = [
    { label: 'Scans (30 jours)', value: String(stats.totalScans), icon: Activity },
    { label: 'Jours actifs', value: String(stats.uniqueDays), icon: CalendarCheck },
    { label: 'Pièces visitées', value: String(activeZones), icon: Soup },
  ];

  return (
    <div className="space-y-4">
      {/* KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-border bg-muted/30 p-4 flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-xl bg-[#00e5d0]/10 border border-[#00e5d0]/20 flex items-center justify-center shrink-0">
                <Icon className="w-4.5 h-4.5 text-[#00e5d0]" />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground leading-tight">{kpi.value}</p>
                <p className="text-[11px] text-muted-foreground/70">{kpi.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Temps moyen par pièce */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Temps moyen par pièce
          </h3>
          <span className="text-[10px] text-muted-foreground/60">30 derniers jours</span>
        </div>
        <div className="max-h-96 overflow-y-auto scrollbar-luxe">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-border">
                <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                  Pièce
                </TableHead>
                <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
                  Scans
                </TableHead>
                <TableHead className="text-[10px] uppercase tracking-wider text-muted-foreground/70 text-right">
                  Temps moyen
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.scansPerZone.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center text-xs text-muted-foreground">
                    Aucune donnée sur la période.
                  </TableCell>
                </TableRow>
              ) : (
                stats.scansPerZone.map((z) => (
                  <TableRow key={z.zoneName} className="border-border hover:bg-muted/40">
                    <TableCell className="py-2.5 text-xs font-medium text-foreground/85">
                      {z.zoneName}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <Badge
                        variant="outline"
                        className="text-[10px] px-2 py-0 rounded-full border-[#00e5d0]/25 text-[#00e5d0] bg-[#00e5d0]/10"
                      >
                        {z.count}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-2.5 text-right text-xs text-muted-foreground">
                      {formatAvgMinutes(z.avgMinutesInRoom)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Heures de pointe */}
      <div className="rounded-xl border border-border bg-muted/30 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
          <BarChart3 className="w-3.5 h-3.5" style={{ color: TEAL }} />
          Heures de pointe
        </h3>
        {stats.peakHours.filter((p) => p.count > 0).length === 0 ? (
          <p className="text-xs text-muted-foreground/60">Aucune activité enregistrée.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {stats.peakHours
              .filter((p) => p.count > 0)
              .sort((a, b) => a.hour - b.hour)
              .map((p) => {
                const isPeak = p.count === maxHourCount;
                return (
                  <span
                    key={p.hour}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors',
                      isPeak
                        ? 'border-[#00e5d0]/40 bg-[#00e5d0]/10 text-[#00e5d0] font-semibold shadow-[0_0_10px_rgba(0,229,208,0.12)]'
                        : 'border-border bg-muted/50 text-muted-foreground',
                    )}
                  >
                    {String(p.hour).padStart(2, '0')}h
                    <span
                      className={cn(
                        'text-[10px]',
                        isPeak ? 'text-[#00e5d0]/80' : 'text-muted-foreground/60',
                      )}
                    >
                      {p.count}
                    </span>
                  </span>
                );
              })}
          </div>
        )}
      </div>

      {/* Rapport hebdomadaire */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4">
        <p className="text-xs text-muted-foreground">
          Le rapport hebdomadaire récapitule l'activité, les habitudes et le menu — prêt à
          imprimer en PDF.
        </p>
        <Button
          type="button"
          onClick={() => window.open('/api/family/report?days=7', '_blank', 'noopener')}
          className="min-h-[44px] bg-gradient-to-r from-[#00e5d0] to-[#0dd3c2] text-[#04201c] hover:opacity-90 font-semibold text-sm shrink-0"
        >
          <FileDown className="w-4 h-4 mr-1.5" />
          Rapport hebdomadaire (PDF)
        </Button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   ONGLET 4 — Menu de la semaine
   ═══════════════════════════════════════════════════════════ */

function WeeklyMenuTab({ onSessionExpired }: { onSessionExpired: () => void }) {
  const [days, setDays] = useState<string[]>(DEFAULT_DAYS);
  const [grid, setGrid] = useState<MenuGridRow[]>([]);
  const [slots, setSlots] = useState<Record<string, SlotDraft>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [todaySummary, setTodaySummary] = useState<string | null>(null);
  const [loadingToday, setLoadingToday] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch<WeeklyMenuData>('/api/menu/weekly');
      setDays(d.days && d.days.length === 7 ? d.days : DEFAULT_DAYS);
      setGrid(d.grid);
      const next: Record<string, SlotDraft> = {};
      for (const row of d.grid) {
        for (const t of ['lunch', 'dinner'] as const) {
          const cell = row[t];
          next[slotKey(row.dayOfWeek, t)] = {
            dishName: cell?.dishName ?? '',
            mealTime: cell?.mealTime ?? (t === 'lunch' ? '12:30' : '20:00'),
            notes: cell?.notes ?? '',
          };
        }
      }
      setSlots(next);
      setDirty(false);
      setFeedback(null);
    } catch (err) {
      setFeedback({ kind: 'err', text: handleFetchError(err, onSessionExpired) });
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateSlot = useCallback((key: string, patch: Partial<SlotDraft>) => {
    setSlots((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    setDirty(true);
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const payload = grid.map((row) => {
        const entries = (['lunch', 'dinner'] as const).map((t) => {
          const s = slots[slotKey(row.dayOfWeek, t)];
          return {
            dayOfWeek: row.dayOfWeek,
            mealType: t,
            dishName: (s?.dishName ?? '').trim(),
            mealTime: TIME_RE.test(s?.mealTime ?? '') ? (s?.mealTime as string) : t === 'lunch' ? '12:30' : '20:00',
            notes: (s?.notes ?? '').trim(),
          };
        });
        return entries;
      }).flat();
      await apiFetch<{ saved: unknown[] }>('/api/menu/weekly', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots: payload }),
      });
      setDirty(false);
      setFeedback({ kind: 'ok', text: 'Menu de la semaine enregistré.' });
      toast.success('Menu enregistré');
    } catch (err) {
      setFeedback({ kind: 'err', text: handleFetchError(err, onSessionExpired) });
    } finally {
      setSaving(false);
    }
  }, [grid, slots, load, onSessionExpired]);

  const loadToday = useCallback(async () => {
    setLoadingToday(true);
    try {
      const d = await apiFetch<MenuTodayData>('/api/menu/today');
      const menu = d.menu;
      const dayName = DEFAULT_DAYS[menu.dayOfWeek] ?? '';
      const lunch = menu.lunch?.dishName
        ? `${menu.lunch.dishName} (${menu.lunch.mealTime})`
        : '—';
      const dinner = menu.dinner?.dishName
        ? `${menu.dinner.dishName} (${menu.dinner.mealTime})`
        : '—';
      setTodaySummary(`${dayName} — Midi : ${lunch} · Soir : ${dinner}`);
    } catch (err) {
      setFeedback({ kind: 'err', text: handleFetchError(err, onSessionExpired) });
    } finally {
      setLoadingToday(false);
    }
  }, [onSessionExpired]);

  if (loading) return <TabLoading label="Chargement du menu de la semaine..." />;

  return (
    <div className="space-y-4">
      {/* Indication contextuelle */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#00e5d0]/15 bg-[#00e5d0]/[0.04] px-4 py-3">
        <Info className="w-4 h-4 text-[#00e5d0] shrink-0 mt-0.5" />
        <p className="text-[11px] text-muted-foreground">
          Le menu du jour alimente les messages contextuels (ex : « Bon appétit ! Le déjeuner
          c'est Riz au poisson. ») et la commande vocale « qu'est-ce qu'on mange ce soir ? ».
        </p>
      </div>

      {/* Grille 7 jours × 2 repas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {grid.map((row) => (
          <div
            key={row.dayOfWeek}
            className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-3"
          >
            <p className="text-xs font-bold text-foreground/85 uppercase tracking-wider">
              {row.dayName}
            </p>
            {(['lunch', 'dinner'] as const).map((t) => {
              const key = slotKey(row.dayOfWeek, t);
              const s = slots[key];
              if (!s) return null;
              const label = t === 'lunch' ? 'Midi' : 'Soir';
              return (
                <div key={t} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'text-[10px] font-semibold uppercase tracking-wider',
                        t === 'lunch' ? 'text-[#00e5d0]' : 'text-[#ff6b4a]',
                      )}
                    >
                      {label}
                    </span>
                    <Input
                      type="time"
                      aria-label={`Heure du repas de ${label.toLowerCase()} du ${row.dayName.toLowerCase()}`}
                      value={s.mealTime}
                      onChange={(e) => updateSlot(key, { mealTime: e.target.value })}
                      className={cn('h-8 w-[104px] text-xs px-2', inputTeal)}
                    />
                  </div>
                  <Input
                    aria-label={`Plat de ${label.toLowerCase()} du ${row.dayName.toLowerCase()}`}
                    placeholder="Plat du repas…"
                    value={s.dishName}
                    onChange={(e) => updateSlot(key, { dishName: e.target.value })}
                    className={cn('h-10 text-sm', inputTeal)}
                  />
                  <Input
                    aria-label={`Notes du repas de ${label.toLowerCase()} du ${row.dayName.toLowerCase()}`}
                    placeholder="Notes (optionnel)"
                    value={s.notes}
                    onChange={(e) => updateSlot(key, { notes: e.target.value })}
                    className={cn('h-8 text-xs text-muted-foreground', inputTeal)}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap">
        <Button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || grid.length === 0}
          className="min-h-[44px] bg-gradient-to-r from-[#00e5d0] to-[#0dd3c2] text-[#04201c] hover:opacity-90 font-semibold text-sm"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
          ) : (
            <Save className="w-4 h-4 mr-1.5" />
          )}
          Enregistrer le menu{dirty ? ' *' : ''}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => void loadToday()}
          disabled={loadingToday}
          className="min-h-[44px] text-[#00e5d0] hover:bg-[#00e5d0]/10 border border-[#00e5d0]/25 text-sm"
        >
          {loadingToday ? (
            <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
          ) : (
            <UtensilsCrossed className="w-4 h-4 mr-1.5" />
          )}
          Menu du jour
        </Button>
        <InlineFeedback feedback={feedback} />
      </div>

      {/* Résumé du jour courant */}
      {todaySummary && (
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 flex items-center gap-2.5">
          <Soup className="w-4 h-4 text-[#ff6b4a] shrink-0" />
          <p className="text-xs text-foreground/80">{todaySummary}</p>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   PANNEAU PRINCIPAL — Onglet 0 (alertes) + 4 onglets
   ═══════════════════════════════════════════════════════════ */

export function FamilyDetectionPanel() {
  const [members, setMembers] = useState<MemberListItem[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  /* Vérification d'alertes (onglet 0, hors onglets) */
  const [checkingAlerts, setCheckingAlerts] = useState(false);
  const [alertResult, setAlertResult] = useState<AlertCheckData | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);

  const onSessionExpired = useCallback(() => setSessionExpired(true), []);

  const fetchMembers = useCallback(async () => {
    setMembersLoading(true);
    setMembersError(null);
    try {
      const d = await apiFetch<{ members: MemberListItem[] }>('/api/family-members');
      setMembers(
        d.members.map((m) => ({
          id: m.id,
          name: m.name,
          role: m.role,
          avatarColor: m.avatarColor,
          isActive: m.isActive,
          status: m.status,
        })),
      );
    } catch (err) {
      setMembersError(handleFetchError(err, onSessionExpired));
    } finally {
      setMembersLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void fetchMembers();
  }, [fetchMembers]);

  const runAlertCheck = useCallback(async () => {
    setCheckingAlerts(true);
    setAlertError(null);
    try {
      const d = await apiFetch<AlertCheckData>('/api/alerts/check', { method: 'POST' });
      setAlertResult({ alerts: d.alerts ?? [], checked: d.checked ?? 0 });
      if ((d.alerts ?? []).length > 0) {
        toast.warning(`${d.alerts.length} anomalie(s) détectée(s)`);
      } else {
        toast.success('Aucune anomalie détectée');
      }
    } catch (err) {
      setAlertError(handleFetchError(err, onSessionExpired));
    } finally {
      setCheckingAlerts(false);
    }
  }, [onSessionExpired]);

  const hasAlertContent = alertResult !== null || alertError !== null;

  return (
    <section aria-label="Détection famille et menu de la semaine" className="mt-6">
      <motion.div variants={fadeUp} initial="initial" animate="animate">
        <Card className="backdrop-blur-xl bg-card/60 border border-border rounded-2xl overflow-hidden gap-0 py-0">
          <div className="p-4 sm:p-6 space-y-4">
            {/* ── En-tête du panneau ── */}
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#00e5d0]/15 flex items-center justify-center shrink-0">
                  <Fingerprint className="w-4.5 h-4.5 text-[#00e5d0]" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-foreground">
                    Détection Famille & Menu de la semaine
                  </h2>
                  <p className="text-xs sm:text-sm text-muted-foreground/70">
                    Habitudes détectées par les scans QR et avatars, journal d'activité,
                    statistiques et menu de la semaine.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                onClick={() => void runAlertCheck()}
                disabled={checkingAlerts || sessionExpired}
                className="min-h-[44px] bg-[#00e5d0]/15 text-[#00e5d0] hover:bg-[#00e5d0]/25 border border-[#00e5d0]/30 font-semibold text-sm shrink-0"
                aria-label="Vérifier les alertes maintenant"
              >
                {checkingAlerts ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : (
                  <BellRing className="w-4 h-4 mr-1.5" />
                )}
                {checkingAlerts ? 'Vérification...' : 'Vérifier les alertes maintenant'}
              </Button>
            </div>

            {/* ── Résultat de la vérification d'alertes (onglet 0) ── */}
            <AnimatePresence>
              {hasAlertContent && (
                <motion.div
                  variants={slideDown}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="overflow-hidden"
                >
                  <div
                    className={cn(
                      'rounded-xl border p-4',
                      alertError
                        ? 'border-[#ff6b4a]/25 bg-[#ff6b4a]/[0.05]'
                        : 'border-border bg-muted/30',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <BellRing className="w-3.5 h-3.5" style={{ color: TEAL }} />
                        Détection d'anomalies
                        {alertResult && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-2 py-0 rounded-full border-border text-muted-foreground bg-muted/50"
                          >
                            {alertResult.checked} membre(s) vérifié(s)
                          </Badge>
                        )}
                      </p>
                      <button
                        type="button"
                        aria-label="Fermer les résultats de vérification"
                        onClick={() => {
                          setAlertResult(null);
                          setAlertError(null);
                        }}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground/60 hover:text-foreground hover:bg-muted/60 transition-colors min-h-[44px] min-w-[44px] sm:min-h-8 sm:min-w-8"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {alertError ? (
                      <p className="text-xs text-[#ff6b4a]">{alertError}</p>
                    ) : alertResult && alertResult.alerts.length === 0 ? (
                      <p className="flex items-center gap-2 text-xs text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        Aucune anomalie détectée
                      </p>
                    ) : (
                      alertResult && (
                        <ul className="space-y-2" aria-label="Alertes détectées">
                          {alertResult.alerts.map((a, i) => (
                            <li
                              key={`${a.type}-${a.memberName}-${i}`}
                              className={cn(
                                'flex items-start gap-2.5 rounded-lg border px-3 py-2.5',
                                a.severity === 'urgent'
                                  ? 'border-[#ff6b4a]/25 bg-[#ff6b4a]/[0.05]'
                                  : 'border-orange-500/25 bg-orange-500/[0.05]',
                              )}
                            >
                              <AlertTriangle
                                className={cn(
                                  'w-4 h-4 shrink-0 mt-0.5',
                                  a.severity === 'urgent'
                                    ? 'text-[#ff6b4a]'
                                    : 'text-orange-400',
                                )}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'text-[9px] px-1.5 py-0 rounded-full',
                                      a.severity === 'urgent'
                                        ? 'border-[#ff6b4a]/30 text-[#ff6b4a] bg-[#ff6b4a]/10'
                                        : 'border-orange-500/30 text-orange-400 bg-orange-500/10',
                                    )}
                                  >
                                    {a.severity === 'urgent' ? 'Urgent' : 'Attention'}
                                  </Badge>
                                  <span className="text-xs font-semibold text-foreground/85">
                                    {a.memberName}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground/60">
                                    {ALERT_TYPE_LABELS[a.type] || a.type}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">{a.message}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {membersError && !sessionExpired && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-orange-500/25 bg-orange-500/[0.05] px-4 py-3">
                <p className="text-xs text-orange-400 flex-1">{membersError}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void fetchMembers()}
                  className="min-h-[44px] text-orange-400 hover:bg-orange-500/10 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                  Réessayer
                </Button>
              </div>
            )}

            <Separator className="opacity-60" />

            {/* ── Session expirée ou onglets ── */}
            {sessionExpired ? (
              <div className="rounded-xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/[0.06] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <LogIn className="w-5 h-5 text-[#ff6b4a] shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#ff6b4a]">
                    Session expirée — reconnectez-vous
                  </p>
                  <p className="text-xs text-muted-foreground/70">
                    Vos données familiales sont protégées. Reconnectez-vous puis rechargez la
                    page.
                  </p>
                </div>
                <a
                  href="/connexion"
                  className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#ff6b4a] text-white text-sm font-semibold hover:bg-[#ff6b4a]/85 transition-colors"
                >
                  Se reconnecter
                </a>
              </div>
            ) : (
              <Tabs defaultValue="habits" className="gap-4">
                <TabsList className="h-auto w-full flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1">
                  <TabsTrigger
                    value="habits"
                    className="data-[state=active]:bg-[#00e5d0]/15 data-[state=active]:text-[#00e5d0] data-[state=active]:border-[#00e5d0]/30 text-xs sm:text-sm flex-1 min-w-[140px] h-9 rounded-lg focus-visible:ring-[#00e5d0]/40"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Membres &amp; habitudes
                  </TabsTrigger>
                  <TabsTrigger
                    value="journal"
                    className="data-[state=active]:bg-[#00e5d0]/15 data-[state=active]:text-[#00e5d0] data-[state=active]:border-[#00e5d0]/30 text-xs sm:text-sm flex-1 min-w-[140px] h-9 rounded-lg focus-visible:ring-[#00e5d0]/40"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    Journal d'activité
                  </TabsTrigger>
                  <TabsTrigger
                    value="stats"
                    className="data-[state=active]:bg-[#00e5d0]/15 data-[state=active]:text-[#00e5d0] data-[state=active]:border-[#00e5d0]/30 text-xs sm:text-sm flex-1 min-w-[140px] h-9 rounded-lg focus-visible:ring-[#00e5d0]/40"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    Statistiques
                  </TabsTrigger>
                  <TabsTrigger
                    value="menu"
                    className="data-[state=active]:bg-[#00e5d0]/15 data-[state=active]:text-[#00e5d0] data-[state=active]:border-[#00e5d0]/30 text-xs sm:text-sm flex-1 min-w-[140px] h-9 rounded-lg focus-visible:ring-[#00e5d0]/40"
                  >
                    <UtensilsCrossed className="w-3.5 h-3.5" />
                    Menu de la semaine
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="habits" className="mt-2">
                  {membersLoading ? (
                    <TabLoading label="Chargement des membres..." />
                  ) : (
                    <MembersHabitsTab members={members} onSessionExpired={onSessionExpired} />
                  )}
                </TabsContent>

                <TabsContent value="journal" className="mt-2">
                  <ActivityJournalTab
                    members={members}
                    onSessionExpired={onSessionExpired}
                  />
                </TabsContent>

                <TabsContent value="stats" className="mt-2">
                  <StatsTab onSessionExpired={onSessionExpired} />
                </TabsContent>

                <TabsContent value="menu" className="mt-2">
                  <WeeklyMenuTab onSessionExpired={onSessionExpired} />
                </TabsContent>
              </Tabs>
            )}
          </div>
        </Card>
      </motion.div>
    </section>
  );
}
