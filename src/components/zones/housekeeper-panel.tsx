'use client';

/* ═══════════════════════════════════════════════════════════════
   PANNEAU QR FEMME DE MÉNAGE — paramétrage (dashboard, Zones & QR)

   Trois onglets internes :
   • CONSIGNES — QR portail, consigne du jour, checklist par zone,
     produits/matériel/sécurité, stocks 1-clic, consignes de départ,
     contact WhatsApp, historique
   • PERSONNELS — staff maison : CRUD (nom, téléphone, rôle) + badge
     QR personnel (/menage/<slug>?staff=<HKST-…>) révocable,
     réactivable, régénérable ; stats 30 j par personne
   • PRÉSENCES & NOTES — sélecteur staff + mois, stats automatiques
     depuis les logs (jours travaillés, tâches, anomalies, photos),
     note mensuelle 1-5 étoiles (globale/ponctualité/qualité +
     commentaire) en upsert, journal filtré par personne
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import QRCode from 'react-qr-code';
import { drawQrBadge, loadQrBadge, QrBadge } from '@/lib/qr-badge';
import { toast } from 'sonner';
import {
  Sparkles,
  Loader2,
  Download,
  Copy,
  CheckCircle2,
  Plus,
  Trash2,
  Save,
  LogOut,
  PackageX,
  DoorOpen,
  ChevronDown,
  MessageCircle,
  Brush,
  Users,
  UserPlus,
  CalendarCheck,
  Star,
  RefreshCw,
  Pencil,
  Ban,
  Phone,
  ShieldBan,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { HousekeeperJournal } from '@/components/housekeeper/housekeeper-journal';

/* ── Types ── */
interface HousekeeperConfigData {
  id: string;
  qrSlug: string;
  isActive: boolean;
  housekeeperName: string | null;
  dailyNotes: string[];
  checklist: Record<string, string[]>;
  supplies: HousekeeperSupplies;
  stockItems: string[];
  whatsappAlerts: boolean;
  departure: string[];
  contactName: string | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
}

interface HousekeeperSupplies {
  equipment?: string;
  productSheets?: Array<{ icon?: string; title?: string; text?: string }>;
  colorCodes?: Array<{ color?: string; usage?: string }>;
}

interface HousekeeperLogEntry {
  id: string;
  type: string;
  staffId?: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

interface HousekeeperStaffEntry {
  id: string;
  name: string;
  phone: string | null;
  role: string;
  roleLabel?: string;
  badgeToken: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stats?: { daysWorked30d: number; lastVisit: string | null };
}

interface HousekeeperReviewEntry {
  id?: string;
  staffId: string;
  periodMonth: string;
  rating: number;
  punctuality: number | null;
  quality: number | null;
  comment: string | null;
  staffName?: string | null;
  staffRole?: string | null;
}

interface StaffAutoStats {
  daysWorked: number;
  tasksDone: number;
  issues: number;
  arrivalDays: string[];
  photoCount: number;
}

const ZONE_KEYS = [
  { key: 'entrée_salon', label: 'Entrée / Salon', emoji: '🛋️' },
  { key: 'chambre', label: 'Chambre', emoji: '🛏️' },
  { key: 'salle_de_bain', label: 'Salle de bain', emoji: '🚿' },
  { key: 'cuisine', label: 'Cuisine', emoji: '🍳' },
];

/* Rôles du staff maison (select du formulaire) */
const STAFF_ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'menage', label: 'Ménage' },
  { value: 'cuisine', label: 'Cuisine' },
  { value: 'jardin', label: 'Jardin' },
  { value: 'gardien', label: 'Gardien' },
  { value: 'autre', label: 'Autre' },
];

/* Onglets internes du panneau */
type PanelTab = 'consignes' | 'personnels' | 'notes';
const PANEL_TABS: Array<{ id: PanelTab; label: string; icon: React.ElementType }> = [
  { id: 'consignes', label: 'Consignes', icon: Sparkles },
  { id: 'personnels', label: 'Personnels', icon: Users },
  { id: 'notes', label: 'Présences & Notes', icon: CalendarCheck },
];

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function fmtMonthFr(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function fmtDayFr(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/* ── Étoiles de notation 1-5 (note mensuelle) ── */
function StarRating({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-2.5">
      <span className="text-xs font-semibold text-[#94a3b8]">{label}</span>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`${label} : ${n} sur 5`}
            className="p-0.5 transition-transform hover:scale-110"
          >
            <Star
              className={cn('h-5 w-5', n <= value ? 'fill-amber-400 text-amber-400' : 'text-[#475569]')}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
   ═══════════════════════════════════════════════════════ */
export function HousekeeperQRPanel() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<HousekeeperConfigData | null>(null);
  const [logs, setLogs] = useState<HousekeeperLogEntry[]>([]);
  const [staff, setStaff] = useState<HousekeeperStaffEntry[]>([]);
  const [reviews, setReviews] = useState<HousekeeperReviewEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>('contact');

  /* ── Onglet interne ── */
  const [tab, setTab] = useState<PanelTab>('consignes');

  /* ── Brouillon d'édition ── */
  const [housekeeperName, setHousekeeperName] = useState('');
  const [dailyNotes, setDailyNotes] = useState<string[]>([]);
  const [checklist, setChecklist] = useState<Record<string, string[]>>({});
  const [supplies, setSupplies] = useState<HousekeeperSupplies>({});
  const [stockItems, setStockItems] = useState<string[]>([]);
  const [whatsappAlerts, setWhatsappAlerts] = useState(true);
  const [departure, setDeparture] = useState<string[]>([]);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactWhatsapp, setContactWhatsapp] = useState('');

  /* Nouveaux champs temporaires pour les listes */
  const [newDailyNote, setNewDailyNote] = useState('');
  const [newStockItem, setNewStockItem] = useState('');
  const [newDeparture, setNewDeparture] = useState('');
  const [newTasks, setNewTasks] = useState<Record<string, string>>({});
  const sheetInputRef = useRef<HTMLInputElement>(null);

  /* ── Personnels : création + édition + actions badge ── */
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('menage');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ name: '', phone: '', role: 'menage' });
  const [staffBusy, setStaffBusy] = useState<string | null>(null);
  const [copiedStaffId, setCopiedStaffId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  /* ── Présences & Notes ── */
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const [autoStats, setAutoStats] = useState<StaffAutoStats | null>(null);
  const [existingReview, setExistingReview] = useState<HousekeeperReviewEntry | null>(null);
  const [reviewDraft, setReviewDraft] = useState({ rating: 0, punctuality: 0, quality: 0, comment: '' });
  const [notesLoading, setNotesLoading] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  const loadPanel = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/housekeeper/config');
      const data = await res.json();
      if (data.success) {
        setLogs(data.logs || []);
        setStaff(data.staff || []);
        setReviews(data.reviews || []);
        if (data.config) fillForm(data.config as HousekeeperConfigData);
        setConfig(data.config ? (data.config as HousekeeperConfigData) : null);
        const firstActive = (data.staff || []).find((s: HousekeeperStaffEntry) => s.isActive);
        setSelectedStaffId((prev) => prev || firstActive?.id || '');
      } else {
        toast.error(data.error || 'Chargement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setLoading(false);
    }
  }, []);

  const fillForm = (c: HousekeeperConfigData) => {
    setHousekeeperName(c.housekeeperName || '');
    setDailyNotes(c.dailyNotes || []);
    setChecklist(
      c.checklist && Object.keys(c.checklist).length
        ? c.checklist
        : {
            "entrée_salon": [],
            chambre: [],
            salle_de_bain: [],
            cuisine: [],
          },
    );
    setSupplies(c.supplies || {});
    setStockItems(c.stockItems || []);
    setWhatsappAlerts(c.whatsappAlerts !== false);
    setDeparture(c.departure || []);
    setContactName(c.contactName || '');
    setContactPhone(c.contactPhone || '');
    setContactWhatsapp(c.contactWhatsapp || '');
  };

  useEffect(() => {
    loadPanel();
  }, [loadPanel]);

  /* ── Onglet Personnels : recharge la liste avec stats 30 j ── */
  const loadStaffWithStats = useCallback(async () => {
    try {
      const res = await fetch('/api/housekeeper/staff');
      const data = await res.json();
      if (data.success) setStaff(data.staff || []);
    } catch {
      /* silencieux — la liste de base reste affichée */
    }
  }, []);

  useEffect(() => {
    if (tab === 'personnels') void loadStaffWithStats();
  }, [tab, loadStaffWithStats]);

  const activate = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/housekeeper/config', { method: 'POST' });
      const data = await res.json();
      if (data.success && data.config) {
        setConfig(data.config as HousekeeperConfigData);
        fillForm(data.config as HousekeeperConfigData);
        toast.success('QR Femme de ménage activé — prérempli avec les consignes types');
      } else {
        toast.error(data.error || 'Activation impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/housekeeper/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          housekeeperName,
          dailyNotes,
          checklist,
          supplies,
          stockItems,
          whatsappAlerts,
          departure,
          contactName,
          contactPhone,
          contactWhatsapp,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (data.success && data.config) {
        setConfig(data.config as HousekeeperConfigData);
        toast.success('Paramétrage enregistré — visible sur le QR Femme de ménage');
      } else {
        toast.error(data.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const scanUrl = useMemo(() => {
    if (typeof window === 'undefined' || !config) return '';
    return `${window.location.origin}/menage/${config.qrSlug}`;
  }, [config]);

  /* ── Badge QR d'un membre du staff : <origine>/menage/<slug>?staff=<HKST-…> ── */
  const staffBadgeUrl = useCallback(
    (token: string) => {
      if (typeof window === 'undefined' || !config) return '';
      return `${window.location.origin}/menage/${config.qrSlug}?staff=${token}`;
    },
    [config],
  );

  const downloadQr = () => {
    if (!config) return;
    const svg = document.getElementById('qr-housekeeper');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = async () => {
      const size = 800;
      canvas.width = size;
      canvas.height = size;
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, size * 0.06, size * 0.06, size * 0.88, size * 0.88);
        drawQrBadge(ctx, await loadQrBadge(), size / 2, size / 2, Math.round(size * 0.26));
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = 'qr-qrdomotik-femme-de-menage.png';
        a.click();
      }
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(svgData);
  };

  /* ── Export PNG du badge staff (canvas 960 px) ── */
  const downloadStaffQr = (s: HousekeeperStaffEntry) => {
    const svg = document.getElementById(`qr-staff-${s.id}`);
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = async () => {
      const size = 960;
      canvas.width = size;
      canvas.height = size;
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, size * 0.06, size * 0.06, size * 0.88, size * 0.88);
        drawQrBadge(ctx, await loadQrBadge(), size / 2, size / 2, Math.round(size * 0.26));
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `badge-qr-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        a.click();
        toast.success(`Badge PNG de ${s.name} téléchargé — à imprimer et à lui remettre`);
      }
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(svgData);
  };

  const copyStaffLink = (s: HousekeeperStaffEntry) => {
    const url = staffBadgeUrl(s.badgeToken);
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedStaffId(s.id);
    setTimeout(() => setCopiedStaffId(null), 2000);
    toast.success('Lien du badge copié');
  };

  /* ── CRUD staff ── */
  const createStaff = async () => {
    const name = newStaffName.trim();
    if (!name) {
      toast.error('Le nom du personnel est requis');
      return;
    }
    setCreatingStaff(true);
    try {
      const res = await fetch('/api/housekeeper/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone: newStaffPhone.trim() || undefined, role: newStaffRole }),
      });
      const data = await res.json();
      if (data.success && data.staff) {
        setStaff((prev) => [...prev, data.staff]);
        setNewStaffName('');
        setNewStaffPhone('');
        setNewStaffRole('menage');
        toast.success(`${name} ajouté(e) — son badge QR est prêt à imprimer`);
      } else {
        toast.error(data.error || 'Création impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setCreatingStaff(false);
    }
  };

  const patchStaff = async (id: string, body: Record<string, unknown>, successMsg?: string) => {
    setStaffBusy(id);
    try {
      const res = await fetch(`/api/housekeeper/staff/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success && data.staff) {
        setStaff((prev) => prev.map((s) => (s.id === id ? { ...s, ...data.staff, stats: s.stats } : s)));
        if (successMsg) toast.success(successMsg);
        return true;
      }
      toast.error(data.error || 'Action impossible');
      return false;
    } catch {
      toast.error('Erreur réseau');
      return false;
    } finally {
      setStaffBusy(null);
    }
  };

  const deleteStaff = async (id: string) => {
    setStaffBusy(id);
    try {
      const res = await fetch(`/api/housekeeper/staff/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setStaff((prev) => prev.filter((s) => s.id !== id));
        setReviews((prev) => prev.filter((r) => r.staffId !== id));
        if (selectedStaffId === id) setSelectedStaffId('');
        setConfirmDeleteId(null);
        toast.success('Personnel supprimé (son historique reste dans le journal)');
      } else {
        toast.error(data.error || 'Suppression impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setStaffBusy(null);
    }
  };

  /* ── Notes mensuelles : chargement des stats auto + note existante ── */
  const loadNotes = useCallback(async () => {
    if (!selectedStaffId) return;
    setNotesLoading(true);
    try {
      const res = await fetch(`/api/housekeeper/reviews?staffId=${selectedStaffId}&periodMonth=${month}`);
      const data = await res.json();
      if (data.success) {
        setAutoStats(data.auto || null);
        const r = data.review as HousekeeperReviewEntry | null;
        setExistingReview(r);
        setReviewDraft({
          rating: r?.rating ?? 0,
          punctuality: r?.punctuality ?? 0,
          quality: r?.quality ?? 0,
          comment: r?.comment ?? '',
        });
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setNotesLoading(false);
    }
  }, [selectedStaffId, month]);

  useEffect(() => {
    if (tab === 'notes') void loadNotes();
  }, [tab, loadNotes]);

  const saveReview = async () => {
    if (!selectedStaffId) return;
    if (!reviewDraft.rating) {
      toast.error('Choisissez d’abord la note globale (étoiles)');
      return;
    }
    setSavingReview(true);
    try {
      const res = await fetch('/api/housekeeper/reviews', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: selectedStaffId,
          periodMonth: month,
          rating: reviewDraft.rating,
          punctuality: reviewDraft.punctuality || null,
          quality: reviewDraft.quality || null,
          comment: reviewDraft.comment.trim() || null,
        }),
      });
      const data = await res.json();
      if (data.success && data.review) {
        const saved = data.review as HousekeeperReviewEntry;
        setExistingReview(saved);
        setReviews((prev) => {
          const idx = prev.findIndex((r) => r.staffId === saved.staffId && r.periodMonth === saved.periodMonth);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], ...saved };
            return next;
          }
          const s = staff.find((x) => x.id === saved.staffId);
          return [{ ...saved, staffName: s?.name ?? null, staffRole: s?.role ?? null }, ...prev];
        });
        toast.success(`Note de ${fmtMonthFr(month)} enregistrée`);
      } else {
        toast.error(data.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSavingReview(false);
    }
  };

  /* ── Aides listes ── */
  const addItem = (arr: string[], set: (v: string[]) => void, value: string, reset: () => void) => {
    const v = value.trim();
    if (!v) return;
    set([...arr, v]);
    reset();
  };

  const addProductSheet = () => {
    const sheets = supplies.productSheets || [];
    setSupplies({
      ...supplies,
      productSheets: [...sheets, { icon: '🧴', title: 'Nouvelle fiche', text: 'Description…' }],
    });
  };

  const addColorCode = () => {
    const codes = supplies.colorCodes || [];
    setSupplies({
      ...supplies,
      colorCodes: [...codes, { color: 'Vert', usage: 'Sols' }],
    });
  };

  const handleSheetFile = (files: FileList | null) => {
    if (!files?.length) return;
    const file = files[0];
    if (file.size > 512 * 1024) {
      toast.error('Image trop lourde (max 500 Ko)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const sheets = supplies.productSheets || [];
      setSupplies({
        ...supplies,
        productSheets: [...sheets, { icon: String(reader.result), title: file.name.replace(/\.[^.]+$/, ''), text: '' }],
      });
    };
    reader.readAsDataURL(file);
  };

  /* ═══════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════ */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
      </div>
    );
  }

  /* ── Pas encore activé : CTA ── */
  if (!config) {
    return (
      <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
        <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30">
            <Sparkles className="w-7 h-7 text-[var(--accent-primary)]" />
          </div>
          <div>
            <h3 className="font-serif text-lg font-semibold text-[#e2e8f0]">QRcode Femme de ménage</h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[#94a3b8]">
              Un QR dédié à votre aide ménagère : pointage arrivée/départ horodaté, consigne du jour,
              checklist par zone, fiches produits &amp; sécurité, alertes stocks 1-clic, signalement
              photo et contact WhatsApp. Activez-le pour le préremplir avec des consignes types
              (tout est modifiable ensuite).
            </p>
          </div>
          <Button
            onClick={activate}
            className="bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_20px_var(--accent-primary-glow)]"
          >
            <Sparkles className="w-4 h-4 mr-2" />
            Activer le QR Femme de ménage
          </Button>
        </CardContent>
      </Card>
    );
  }

  /* ── Section repliable ── */
  const Section = ({
    id,
    title,
    icon: Icon,
    children,
    badge,
  }: {
    id: string;
    title: string;
    icon: React.ElementType;
    children: React.ReactNode;
    badge?: string;
  }) => {
    const open = openSection === id;
    return (
      <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.03]">
        <button
          onClick={() => setOpenSection(open ? null : id)}
          className="flex w-full items-center justify-between px-4 py-3"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-[#e2e8f0]">
            <Icon className="w-4 h-4 text-[var(--accent-primary)]" />
            {title}
            {badge && (
              <span className="rounded-full bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-primary)]">
                {badge}
              </span>
            )}
          </span>
          <ChevronDown className={cn('w-4 h-4 text-[#64748b] transition-transform', open && 'rotate-180')} />
        </button>
        {open && <div className="border-t border-white/[0.06] px-4 py-4">{children}</div>}
      </div>
    );
  };

  const inputCls =
    'w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-[#e2e8f0] placeholder-[#64748b] focus:outline-none focus:border-[var(--accent-primary)]/40';

  /* ── Carte d'un membre du staff (badge QR + actions) ── */
  const StaffCard = ({ s }: { s: HousekeeperStaffEntry }) => {
    const editing = editingStaffId === s.id;
    const busy = staffBusy === s.id;
    const roleLabel = s.roleLabel || STAFF_ROLE_OPTIONS.find((r) => r.value === s.role)?.label || s.role;
    const badgeUrl = staffBadgeUrl(s.badgeToken);
    return (
      <div
        className={cn(
          'rounded-2xl border bg-black/20 p-4',
          s.isActive ? 'border-white/[0.07]' : 'border-rose-500/25 opacity-80',
        )}
      >
        {/* En-tête : identité + état */}
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)]/15 text-sm font-bold text-[var(--accent-primary)]">
            {s.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-bold text-[#e2e8f0]">
              <span className="truncate">{s.name}</span>
              {s.isActive ? (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-400">
                  ACTIF
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-rose-500/15 px-2 py-0.5 text-[9px] font-bold text-rose-400">
                  RÉVOQUÉ
                </span>
              )}
            </p>
            <p className="mt-0.5 text-[11px] text-[#64748b]">
              {roleLabel}
              {s.phone ? ` · ${s.phone}` : ''}
            </p>
            {s.stats && (
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                {s.stats.daysWorked30d} jour{s.stats.daysWorked30d > 1 ? 's' : ''} travaillé
                {s.stats.daysWorked30d > 1 ? 's' : ''} sur 30 · dernière visite {fmtDayFr(s.stats.lastVisit)}
              </p>
            )}
          </div>
          <button
            onClick={() => {
              setEditingStaffId(editing ? null : s.id);
              setEditDraft({ name: s.name, phone: s.phone || '', role: s.role });
            }}
            className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-white/[0.06] hover:text-[#94a3b8]"
            aria-label={`Modifier ${s.name}`}
            title="Modifier"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>

        {/* Formulaire d'édition en ligne */}
        {editing && (
          <div className="mt-3 space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
            <input
              value={editDraft.name}
              onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
              placeholder="Nom du personnel"
              className={inputCls}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={editDraft.phone}
                onChange={(e) => setEditDraft({ ...editDraft, phone: e.target.value })}
                placeholder="Téléphone (optionnel)"
                className={inputCls}
              />
              <select
                value={editDraft.role}
                onChange={(e) => setEditDraft({ ...editDraft, role: e.target.value })}
                className={inputCls}
                aria-label="Rôle"
              >
                {STAFF_ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value} className="bg-[#101828]">
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  const ok = await patchStaff(s.id, { action: 'update', ...editDraft }, 'Fiche mise à jour');
                  if (ok) setEditingStaffId(null);
                }}
                className="bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1" />}
                Enregistrer
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingStaffId(null)} className="text-[#64748b]">
                Annuler
              </Button>
            </div>
          </div>
        )}

        {/* Badge QR personnel */}
        <div className="mt-3 flex gap-3">
          <div className="relative shrink-0 rounded-xl bg-white p-2.5">
            {badgeUrl && (
              <QRCode id={`qr-staff-${s.id}`} value={badgeUrl} size={120} bgColor="#ffffff" fgColor="#04201c" level="H" />
            )}
            <QrBadge widthPx={34} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
              Badge QR personnel (scan = identification automatique)
            </p>
            <code className="mt-1 block truncate rounded-lg bg-black/40 px-2 py-1.5 font-mono text-[10px] text-[#94a3b8]">
              {badgeUrl}
            </code>
            <p className="mt-1 font-mono text-[10px] text-[#475569]">Token : {s.badgeToken}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                onClick={() => downloadStaffQr(s)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-semibold text-[#94a3b8] transition-colors hover:bg-white/[0.1]"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                onClick={() => copyStaffLink(s)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-semibold text-[#94a3b8] transition-colors hover:bg-white/[0.1]"
              >
                {copiedStaffId === s.id ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#34d399]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copier le lien
              </button>
            </div>
          </div>
        </div>

        {/* Actions badge : révoquer / réactiver / régénérer / supprimer */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {s.isActive ? (
            <button
              onClick={() => void patchStaff(s.id, { action: 'revoke' }, `Badge de ${s.name} révoqué — le QR ne fonctionne plus`)}
              disabled={busy}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-400 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
            >
              <ShieldBan className="w-3.5 h-3.5" />
              Révoquer
            </button>
          ) : (
            <button
              onClick={() => void patchStaff(s.id, { action: 'reactivate' }, `Badge de ${s.name} réactivé`)}
              disabled={busy}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Réactiver
            </button>
          )}
          <button
            onClick={() => void patchStaff(s.id, { action: 'regenerate' }, 'Nouveau badge généré — imprimez-le et détruisez l’ancien')}
            disabled={busy}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-semibold text-[#94a3b8] transition-colors hover:bg-white/[0.1] disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Régénérer
          </button>
          {confirmDeleteId === s.id ? (
            <>
              <button
                onClick={() => void deleteStaff(s.id)}
                disabled={busy}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-[11px] font-bold text-rose-400 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Confirmer la suppression
              </button>
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[36px] rounded-lg px-2 text-[11px] text-[#64748b]"
              >
                Annuler
              </button>
            </>
          ) : (
            <button
              onClick={() => setConfirmDeleteId(s.id)}
              disabled={busy}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-semibold text-[#64748b] transition-colors hover:border-rose-500/30 hover:text-rose-400 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Supprimer
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr] items-start">
      {/* ═══ COLONNE GAUCHE : QR + contact rapide ═══ */}
      <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
        <CardContent className="flex flex-col items-center gap-4 p-6">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            className="relative p-4 rounded-2xl bg-white shadow-lg shadow-black/20"
          >
            {scanUrl && (
              <QRCode id="qr-housekeeper" value={scanUrl} size={200} bgColor="#ffffff" fgColor="#04201c" level="H" />
            )}
            <QrBadge widthPx={52} />
          </motion.div>
          <div className="w-full">
            <p className="text-[10px] text-[#475569] uppercase tracking-wider font-medium mb-1.5">
              URL du portail ménage
            </p>
            <div className="flex items-center gap-2 p-2.5 rounded-lg glass border-white/[0.06]">
              <code className="text-xs text-[#94a3b8] flex-1 truncate font-mono">{scanUrl}</code>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(scanUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="shrink-0 p-1.5 rounded-md hover:bg-white/[0.06] transition-colors"
                title="Copier l'URL"
                aria-label="Copier l'URL du portail ménage"
              >
                {copied ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#34d399]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#64748b]" />
                )}
              </button>
            </div>
          </div>
          <Button onClick={downloadQr} className="w-full bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_16px_var(--accent-primary-glow)] transition-all">
            <Download className="w-4 h-4 mr-2" />
            Télécharger PNG
          </Button>
          <p className="text-[11px] leading-relaxed text-[#94a3b8] text-center">
            Imprimez ce QR et collez-le dans la maison (frigo, entrée). Au scan, votre aide ménagère
            pointe son arrivée/départ, coche les zones, signale les stocks et envoie ses preuves photo.
            Chaque membre du staff dispose en plus de son badge personnel (onglet Personnels).
          </p>
        </CardContent>
      </Card>

      {/* ═══ COLONNE DROITE : ONGLETS ═══ */}
      <div className="space-y-3">
        {/* Barre d'onglets */}
        <div className="flex gap-1.5 rounded-2xl border border-white/[0.07] bg-black/25 p-1.5">
          {PANEL_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id}
              className={cn(
                'flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-all',
                tab === t.id
                  ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]'
                  : 'border-transparent text-[#64748b] hover:text-[#94a3b8]',
              )}
            >
              <t.icon className="h-4 w-4" />
              <span className="hidden sm:inline">{t.label}</span>
              <span className="sm:hidden">{t.id === 'notes' ? 'Notes' : t.label}</span>
            </button>
          ))}
        </div>

        {/* ═══ ONGLET CONSIGNES ═══ */}
        {tab === 'consignes' && (
          <>
            {/* Contact + alertes */}
            <Section id="contact" title="Contact & alertes WhatsApp" icon={MessageCircle}>
              <div className="grid gap-3 sm:grid-cols-2">
                <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Nom du contact (ex: Ousmane)" className={inputCls} />
                <input value={housekeeperName} onChange={(e) => setHousekeeperName(e.target.value)} placeholder="Prénom de l'aide ménagère (ex: Fatou)" className={inputCls} />
                <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="Téléphone (ex: +221770000000)" className={inputCls} />
                <input value={contactWhatsapp} onChange={(e) => setContactWhatsapp(e.target.value)} placeholder="WhatsApp (ex: +221770000000)" className={inputCls} />
              </div>
              <button
                onClick={() => setWhatsappAlerts(!whatsappAlerts)}
                className={cn(
                  'mt-3 flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition-all',
                  whatsappAlerts
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'border-white/10 bg-black/25 text-[#94a3b8]',
                )}
              >
                {whatsappAlerts ? <CheckCircle2 className="w-5 h-5" /> : <MessageCircle className="w-5 h-5 opacity-40" />}
                Alerte WhatsApp directe à chaque alerte stock (message pré-rempli)
              </button>
            </Section>

            {/* Consigne du jour */}
            <Section id="daily" title="Consigne du jour / Priorités" icon={Sparkles} badge={`${dailyNotes.length}`}>
              <div className="space-y-2">
                {dailyNotes.map((note, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-400">{i + 1}</span>
                    <input
                      value={note}
                      onChange={(e) => setDailyNotes(dailyNotes.map((n, j) => (j === i ? e.target.value : n)))}
                      className={inputCls}
                    />
                    <button onClick={() => setDailyNotes(dailyNotes.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-rose-500/10 hover:text-rose-400" aria-label="Supprimer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <input
                    value={newDailyNote}
                    onChange={(e) => setNewDailyNote(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addItem(dailyNotes, setDailyNotes, newDailyNote, () => setNewDailyNote(''))}
                    placeholder="Ex : Changer les draps de la chambre 2 aujourd'hui"
                    className={inputCls}
                  />
                  <Button onClick={() => addItem(dailyNotes, setDailyNotes, newDailyNote, () => setNewDailyNote(''))} size="sm" className="shrink-0 bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25">
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </Section>

            {/* Checklist par zone */}
            <Section id="zones" title="Checklist par zone" icon={DoorOpen}>
              <div className="space-y-4">
                {ZONE_KEYS.map((z) => {
                  const tasks = checklist[z.key] || [];
                  return (
                    <div key={z.key} className="rounded-2xl border border-white/[0.07] bg-black/20 p-3.5">
                      <p className="mb-2 text-sm font-semibold text-[#e2e8f0]">
                        {z.emoji} {z.label}
                      </p>
                      <div className="space-y-2">
                        {tasks.map((task, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <input
                              value={task}
                              onChange={(e) => setChecklist({ ...checklist, [z.key]: tasks.map((t, j) => (j === i ? e.target.value : t)) })}
                              className={inputCls}
                            />
                            <button
                              onClick={() => setChecklist({ ...checklist, [z.key]: tasks.filter((_, j) => j !== i) })}
                              className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-rose-500/10 hover:text-rose-400"
                              aria-label="Supprimer la tâche"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                          <input
                            value={newTasks[z.key] || ''}
                            onChange={(e) => setNewTasks({ ...newTasks, [z.key]: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                addItem(tasks, (v) => setChecklist({ ...checklist, [z.key]: v }), newTasks[z.key] || '', () => setNewTasks({ ...newTasks, [z.key]: '' }));
                              }
                            }}
                            placeholder="Ajouter une tâche…"
                            className={inputCls}
                          />
                          <Button
                            size="sm"
                            className="shrink-0 bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25"
                            onClick={() => addItem(tasks, (v) => setChecklist({ ...checklist, [z.key]: v }), newTasks[z.key] || '', () => setNewTasks({ ...newTasks, [z.key]: '' }))}
                          >
                            <Plus className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>

            {/* Produits, matériel & sécurité */}
            <Section id="supplies" title="Produits, matériel & sécurité" icon={Brush}>
              <p className="mb-1.5 text-xs font-semibold text-[#94a3b8]">📍 Emplacement du matériel</p>
              <textarea
                value={supplies.equipment || ''}
                onChange={(e) => setSupplies({ ...supplies, equipment: e.target.value })}
                rows={2}
                placeholder="Balai : placard couloir · Aspirateur : garage…"
                className={cn(inputCls, 'mb-4 resize-none')}
              />

              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-[#94a3b8]">Quel produit pour quelle surface</p>
                <input ref={sheetInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { handleSheetFile(e.target.files); e.target.value = ''; }} />
                <button onClick={() => sheetInputRef.current?.click()} className="text-[10px] font-bold text-[var(--accent-primary)] hover:underline">
                  + Image
                </button>
              </div>
              <div className="space-y-2">
                {(supplies.productSheets || []).map((sheet, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/20 p-2">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/5 text-xl">
                      {sheet.icon?.startsWith('data:') ? (
                        <img src={sheet.icon} alt="" className="h-full w-full object-cover" />
                      ) : (
                        sheet.icon || '🧴'
                      )}
                    </span>
                    <input
                      value={sheet.title || ''}
                      onChange={(e) => setSupplies({ ...supplies, productSheets: (supplies.productSheets || []).map((s, j) => (j === i ? { ...s, title: e.target.value } : s)) })}
                      placeholder="Titre (ex : Spray bleu)"
                      className={cn(inputCls, 'flex-1')}
                    />
                    <input
                      value={sheet.text || ''}
                      onChange={(e) => setSupplies({ ...supplies, productSheets: (supplies.productSheets || []).map((s, j) => (j === i ? { ...s, text: e.target.value } : s)) })}
                      placeholder="Règle (ex : vitres uniquement)"
                      className={cn(inputCls, 'flex-1')}
                    />
                    <button
                      onClick={() => setSupplies({ ...supplies, productSheets: (supplies.productSheets || []).filter((_, j) => j !== i) })}
                      className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-rose-500/10 hover:text-rose-400"
                      aria-label="Supprimer la fiche"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" onClick={addProductSheet} className="text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/10">
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Ajouter une fiche produit
                </Button>
              </div>

              <div className="mb-2 mt-4 flex items-center justify-between">
                <p className="text-xs font-semibold text-[#94a3b8]">Tri des chiffons / serpillières (code couleur)</p>
              </div>
              <div className="space-y-2">
                {(supplies.colorCodes || []).map((cc, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={cc.color || ''}
                      onChange={(e) => setSupplies({ ...supplies, colorCodes: (supplies.colorCodes || []).map((c, j) => (j === i ? { ...c, color: e.target.value } : c)) })}
                      placeholder="Couleur (ex : Rouge)"
                      className={cn(inputCls, 'w-36 shrink-0')}
                    />
                    <input
                      value={cc.usage || ''}
                      onChange={(e) => setSupplies({ ...supplies, colorCodes: (supplies.colorCodes || []).map((c, j) => (j === i ? { ...c, usage: e.target.value } : c)) })}
                      placeholder="Usage (ex : toilettes)"
                      className={inputCls}
                    />
                    <button
                      onClick={() => setSupplies({ ...supplies, colorCodes: (supplies.colorCodes || []).filter((_, j) => j !== i) })}
                      className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-rose-500/10 hover:text-rose-400"
                      aria-label="Supprimer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" onClick={addColorCode} className="text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/10">
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Ajouter un code couleur
                </Button>
              </div>
            </Section>

            {/* Stocks */}
            <Section id="stock" title="Stocks — alertes 1 clic" icon={PackageX} badge={`${stockItems.length}`}>
              <div className="space-y-2">
                {stockItems.map((item, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={item}
                      onChange={(e) => setStockItems(stockItems.map((s, j) => (j === i ? e.target.value : s)))}
                      className={inputCls}
                    />
                    <button onClick={() => setStockItems(stockItems.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-rose-500/10 hover:text-rose-400" aria-label="Supprimer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <input
                    value={newStockItem}
                    onChange={(e) => setNewStockItem(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addItem(stockItems, setStockItems, newStockItem, () => setNewStockItem(''))}
                    placeholder="Ex : Sachets poubelle"
                    className={inputCls}
                  />
                  <Button onClick={() => addItem(stockItems, setStockItems, newStockItem, () => setNewStockItem(''))} size="sm" className="shrink-0 bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25">
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </Section>

            {/* Consignes de départ */}
            <Section id="departure" title="Consignes de départ" icon={LogOut} badge={`${departure.length}`}>
              <div className="space-y-2">
                {departure.map((item, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={item}
                      onChange={(e) => setDeparture(departure.map((d, j) => (j === i ? e.target.value : d)))}
                      className={inputCls}
                    />
                    <button onClick={() => setDeparture(departure.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-2 text-[#64748b] hover:bg-rose-500/10 hover:text-rose-400" aria-label="Supprimer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <input
                    value={newDeparture}
                    onChange={(e) => setNewDeparture(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addItem(departure, setDeparture, newDeparture, () => setNewDeparture(''))}
                    placeholder="Ex : Climatisation éteinte"
                    className={inputCls}
                  />
                  <Button onClick={() => addItem(departure, setDeparture, newDeparture, () => setNewDeparture(''))} size="sm" className="shrink-0 bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25">
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </Section>

            {/* Sauvegarde */}
            <Button
              onClick={save}
              disabled={saving}
              className="w-full bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_20px_var(--accent-primary-glow)] py-5"
            >
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Enregistrer le paramétrage
            </Button>

            {/* Historique — même rendu que le QR salon « Infos ménage » (harmonisé) */}
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <p className="mb-3 text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                Historique (pointages, alertes, anomalies)
              </p>
              <HousekeeperJournal
                logs={logs}
                housekeeperName={housekeeperName || config?.housekeeperName || null}
                scrollClass="max-h-80"
                emptyLabel="Rien pour l'instant — les pointages et signalements de votre aide ménagère apparaîtront ici."
              />
            </div>
          </>
        )}

        {/* ═══ ONGLET PERSONNELS ═══ */}
        {tab === 'personnels' && (
          <>
            <p className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-[#94a3b8]">
              Chaque membre du staff reçoit un badge QR personnel. Au scan, le portail l&apos;identifie
              automatiquement : pointages, photos avant/après et anomalies sont signés à son prénom.
              Révoquez un badge en un clic si le téléphone est perdu ou en cas de départ.
            </p>

            {/* Création */}
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[#e2e8f0]">
                <UserPlus className="w-4 h-4 text-[var(--accent-primary)]" />
                Ajouter un membre du personnel
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void createStaff()}
                  placeholder="Nom (ex : Fatou)"
                  className={inputCls}
                />
                <input
                  value={newStaffPhone}
                  onChange={(e) => setNewStaffPhone(e.target.value)}
                  placeholder="Téléphone (optionnel)"
                  className={inputCls}
                />
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value)}
                  className={inputCls}
                  aria-label="Rôle"
                >
                  {STAFF_ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value} className="bg-[#101828]">
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                onClick={() => void createStaff()}
                disabled={creatingStaff}
                size="sm"
                className="mt-2.5 bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25"
              >
                {creatingStaff ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <UserPlus className="w-4 h-4 mr-1.5" />}
                Créer le badge
              </Button>
            </div>

            {/* Liste du staff */}
            {staff.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/[0.1] bg-black/20 px-4 py-8 text-center text-xs text-[#64748b]">
                Aucun personnel enregistré — ajoutez votre aide ménagère, jardinier ou gardien ci-dessus.
              </p>
            ) : (
              staff.map((s) => <StaffCard key={s.id} s={s} />)
            )}
          </>
        )}

        {/* ═══ ONGLET PRÉSENCES & NOTES ═══ */}
        {tab === 'notes' && (
          <>
            {/* Sélecteurs staff + mois */}
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className={inputCls}
                  aria-label="Personnel"
                >
                  <option value="" className="bg-[#101828]">
                    — Choisir un personnel —
                  </option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#101828]">
                      {s.name} {s.isActive ? '' : '(révoqué)'}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setMonth(shiftMonth(month, -1))}
                    className="flex h-[42px] w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/25 text-[#94a3b8] hover:bg-white/[0.06]"
                    aria-label="Mois précédent"
                  >
                    <ChevronDown className="h-4 w-4 rotate-90" />
                  </button>
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => e.target.value && setMonth(e.target.value)}
                    className={inputCls}
                    aria-label="Mois de performance"
                  />
                  <button
                    onClick={() => setMonth(shiftMonth(month, 1))}
                    className="flex h-[42px] w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/25 text-[#94a3b8] hover:bg-white/[0.06]"
                    aria-label="Mois suivant"
                  >
                    <ChevronDown className="h-4 w-4 -rotate-90" />
                  </button>
                </div>
              </div>
            </div>

            {!selectedStaffId ? (
              <p className="rounded-2xl border border-dashed border-white/[0.1] bg-black/20 px-4 py-8 text-center text-xs text-[#64748b]">
                Choisissez un membre du personnel pour voir ses présences et saisir sa note du mois.
              </p>
            ) : notesLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
              </div>
            ) : (
              <>
                {/* Stats automatiques du mois */}
                {autoStats && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { label: 'Jours travaillés', value: autoStats.daysWorked },
                      { label: 'Tâches faites', value: autoStats.tasksDone },
                      { label: 'Anomalies', value: autoStats.issues },
                      { label: 'Photos envoyées', value: autoStats.photoCount },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5 text-center">
                        <p className="font-serif text-2xl font-bold text-[#e2e8f0]">{k.value}</p>
                        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">{k.label}</p>
                      </div>
                    ))}
                  </div>
                )}
                {autoStats && autoStats.arrivalDays.length > 0 && (
                  <p className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-[11px] leading-relaxed text-[#94a3b8]">
                    Jours de présence en {fmtMonthFr(month)} :{' '}
                    {autoStats.arrivalDays
                      .map((d) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))
                      .join(', ')}
                  </p>
                )}

                {/* Éditeur de note mensuelle (upsert) */}
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                  <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-[#e2e8f0]">
                    <Star className="w-4 h-4 text-[var(--accent-primary)]" />
                    Note de performance — {fmtMonthFr(month)}
                    {existingReview && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-400">
                        SAISIE
                      </span>
                    )}
                  </p>
                  <p className="mb-3 text-[11px] text-[#64748b]">
                    Pré-calculée automatiquement depuis les logs (présences, tâches, anomalies), ajustable
                    librement. Une seule note par mois et par personne.
                  </p>
                  <div className="space-y-2">
                    <StarRating label="Note globale" value={reviewDraft.rating} onChange={(n) => setReviewDraft({ ...reviewDraft, rating: n })} />
                    <StarRating label="Ponctualité" value={reviewDraft.punctuality} onChange={(n) => setReviewDraft({ ...reviewDraft, punctuality: n })} />
                    <StarRating label="Qualité du travail" value={reviewDraft.quality} onChange={(n) => setReviewDraft({ ...reviewDraft, quality: n })} />
                    <textarea
                      value={reviewDraft.comment}
                      onChange={(e) => setReviewDraft({ ...reviewDraft, comment: e.target.value })}
                      rows={3}
                      placeholder="Commentaire du mois (optionnel) — points forts, points à améliorer…"
                      className={cn(inputCls, 'resize-none')}
                    />
                    <Button
                      onClick={() => void saveReview()}
                      disabled={savingReview}
                      className="w-full bg-gradient-gold text-[#04201c] font-semibold"
                    >
                      {savingReview ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                      {existingReview ? 'Mettre à jour la note' : 'Enregistrer la note'}
                    </Button>
                  </div>
                </div>

                {/* Journal filtré par staff */}
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                  <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#e2e8f0]">
                    <CalendarCheck className="w-4 h-4 text-[var(--accent-primary)]" />
                    Journal de {staff.find((s) => s.id === selectedStaffId)?.name || 'ce membre'}
                  </p>
                  <HousekeeperJournal
                    logs={logs.filter((l) => l.staffId === selectedStaffId)}
                    housekeeperName={staff.find((s) => s.id === selectedStaffId)?.name || null}
                    scrollClass="max-h-96"
                    emptyLabel="Aucune action signée par ce membre pour le moment."
                  />
                </div>
              </>
            )}

            {/* Toutes les notes du foyer */}
            {reviews.length > 0 && (
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#e2e8f0]">
                  <Users className="w-4 h-4 text-[var(--accent-primary)]" />
                  Toutes les notes du foyer
                </p>
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {reviews.map((r, i) => (
                    <div key={r.id || `${r.staffId}-${r.periodMonth}-${i}`} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-white/90">
                          {r.staffName || 'Personnel'} · {fmtMonthFr(r.periodMonth)}
                        </p>
                        {r.comment && <p className="mt-0.5 truncate text-[11px] text-[#64748b]">{r.comment}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star key={n} className={cn('h-3.5 w-3.5', n <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-[#475569]')} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
