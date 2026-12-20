'use client';

/* ═══════════════════════════════════════════════════════════════
   PANNEAU QR FEMME DE MÉNAGE — paramétrage (dashboard, Zones & QR)

   • Active le QR (slug public /menage/{slug}) et l'affiche
   • Paramètre : consignes du jour, checklists par zone,
     produits/matériel/sécurité, stocks 1-clic, consignes de départ,
     contact (WhatsApp / appel), alertes WhatsApp
   • Historique : pointages, alertes stocks, anomalies (photos), fins
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import QRCode from 'react-qr-code';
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
  LogIn,
  LogOut,
  PackageX,
  AlertTriangle,
  DoorOpen,
  ChevronDown,
  MessageCircle,
  Brush,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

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
  payload: Record<string, unknown>;
  createdAt: string;
}

const ZONE_KEYS = [
  { key: 'entrée_salon', label: 'Entrée / Salon', emoji: '🛋️' },
  { key: 'chambre', label: 'Chambre', emoji: '🛏️' },
  { key: 'salle_de_bain', label: 'Salle de bain', emoji: '🚿' },
  { key: 'cuisine', label: 'Cuisine', emoji: '🍳' },
];

const LOG_META: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  arrival: { label: 'Arrivée', icon: LogIn, color: 'text-emerald-400' },
  departure: { label: 'Départ', icon: LogOut, color: 'text-rose-400' },
  task: { label: 'Tâche cochée', icon: CheckCircle2, color: 'text-cyan-400' },
  departure_task: { label: 'Checklist de départ', icon: CheckCircle2, color: 'text-teal-400' },
  supply: { label: 'Alerte stock', icon: PackageX, color: 'text-orange-400' },
  issue: { label: 'Anomalie signalée', icon: AlertTriangle, color: 'text-rose-400' },
  done: { label: 'Ménage terminé', icon: Sparkles, color: 'text-emerald-400' },
};

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* ═══════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
   ═══════════════════════════════════════════════════════ */
export function HousekeeperQRPanel() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<HousekeeperConfigData | null>(null);
  const [logs, setLogs] = useState<HousekeeperLogEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>('contact');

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

  const loadPanel = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/housekeeper/config');
      const data = await res.json();
      if (data.success) {
        setLogs(data.logs || []);
        if (data.config) fillForm(data.config as HousekeeperConfigData);
        setConfig(data.config ? (data.config as HousekeeperConfigData) : null);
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

  const downloadQr = () => {
    if (!config) return;
    const svg = document.getElementById('qr-housekeeper');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      const size = 800;
      canvas.width = size;
      canvas.height = size;
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, size * 0.06, size * 0.06, size * 0.88, size * 0.88);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = 'qr-femme-de-menage.png';
        a.click();
      }
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(svgData);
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
          </p>
        </CardContent>
      </Card>

      {/* ═══ COLONNE DROITE : PARAMÉTRAGE ═══ */}
      <div className="space-y-3">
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

        {/* Historique */}
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
          <p className="mb-3 text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
            Historique (pointages, alertes, anomalies)
          </p>
          {logs.length === 0 ? (
            <p className="text-xs text-[#64748b]">
              Rien pour l&apos;instant — les pointages et signalements de votre aide ménagère apparaîtront ici.
            </p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {logs.map((log) => {
                const meta = LOG_META[log.type] || LOG_META.task;
                const Icon = meta.icon;
                const p = log.payload;
                return (
                  <div key={log.id} className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5">
                    <Icon className={cn('w-4 h-4 mt-0.5 shrink-0', meta.color)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#e2e8f0]">
                        {meta.label}
                        {log.type === 'task' && p.zone ? ` · ${String(p.zone).replace('_', ' ')}` : ''}
                        {log.type === 'supply' && p.item ? ` · ${String(p.item)}` : ''}
                      </p>
                      {(log.type === 'task' || log.type === 'departure_task') && !!p.task && (
                        <p className="text-[11px] text-[#94a3b8] truncate">{String(p.task)}</p>
                      )}
                      {log.type === 'issue' && !!p.note ? (
                        <p className="text-[11px] text-[#94a3b8]">{String(p.note)}</p>
                      ) : null}
                      {Array.isArray(p.photos) && p.photos.length > 0 && (
                        <div className="mt-1.5 flex gap-1.5">
                          {(p.photos as string[]).slice(0, 4).map((photo, i) => (
                            <img key={i} src={photo} alt="preuve" className="h-12 w-12 rounded-lg border border-white/10 object-cover" />
                          ))}
                        </div>
                      )}
                      <p className="mt-1 text-[10px] text-[#475569]">{fmtDateTime(log.createdAt)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
