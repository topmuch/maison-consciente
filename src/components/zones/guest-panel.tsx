'use client';

/* ═══════════════════════════════════════════════════════════════
   PANNEAU QR INVITÉ — passes temporaires (dashboard, Zones & QR)

   • Crée des passes invités valables 4/24/48/72 h (token GPAS-…,
     QR pointant vers /g/<token>) avec zones autorisées
   • Affiche le QR + export PNG 960px + copie du lien
   • Liste des passes : statut dérivé (Actif / Expiré / Révoqué),
     compte à rebours, actions Révoquer / Prolonger / Supprimer
   • Journal d'entrée/sortie récent (30 derniers événements)
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import QRCodeLib from 'react-qr-code';
import { drawQrBadge, loadQrBadge, QrBadge } from '@/lib/qr-badge';
import { toast } from 'sonner';
import {
  Ban,
  CheckCircle2,
  Clock4,
  Copy,
  Download,
  DoorOpen,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  QrCode,
  StickyNote,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/* ── Types de l'API /api/guest-passes ── */
interface GuestPassData {
  id: string;
  token: string;
  guestName: string;
  guestType: string;
  company: string | null;
  phone: string | null;
  allowedZoneIds: string[];
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  status: 'actif' | 'expire' | 'revoque';
}

interface GuestJournalEntry {
  id: string;
  guestPassId: string;
  type: string;
  note: string;
  guestName: string;
  guestType: string;
  createdAt: string;
}

interface ZoneLite {
  id: string;
  name: string;
  icon: string;
}

const DURATIONS = [
  { hours: 4, label: '4 h' },
  { hours: 24, label: '24 h' },
  { hours: 48, label: '48 h' },
  { hours: 72, label: '72 h' },
];

const GUEST_TYPES = [
  { value: 'invite', label: 'Invité' },
  { value: 'artisan', label: 'Artisan' },
  { value: 'livreur', label: 'Livreur' },
];

const TYPE_LABELS: Record<string, string> = {
  invite: 'Invité',
  artisan: 'Artisan',
  livreur: 'Livreur',
};

const STATUS_BADGES: Record<GuestPassData['status'], { label: string; className: string }> = {
  actif: { label: 'Actif', className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400' },
  expire: { label: 'Expiré', className: 'border-white/15 bg-white/[0.06] text-[#94a3b8]' },
  revoque: { label: 'Révoqué', className: 'border-rose-500/40 bg-rose-500/10 text-rose-400' },
};

const EXTEND_OPTIONS = [
  { hours: 4, label: '+4 h' },
  { hours: 24, label: '+24 h' },
  { hours: 48, label: '+48 h' },
  { hours: 72, label: '+72 h' },
];

/* ── Compte à rebours « encore 23 h 12 min » ── */
function formatRemaining(expiresAt: string, now: number): string {
  const msLeft = new Date(expiresAt).getTime() - now;
  if (msLeft <= 0) return 'expiré';
  const totalMin = Math.floor(msLeft / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

function hhmm(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return '';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ';
}

export function GuestQRPanel() {
  const [loading, setLoading] = useState(true);
  const [passes, setPasses] = useState<GuestPassData[]>([]);
  const [journal, setJournal] = useState<GuestJournalEntry[]>([]);
  const [zones, setZones] = useState<ZoneLite[]>([]);
  const [zoneNames, setZoneNames] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());

  /* ── Formulaire ── */
  const [showForm, setShowForm] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestType, setGuestType] = useState('invite');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [durationHours, setDurationHours] = useState(24);
  const [selectedZoneIds, setSelectedZoneIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  /* ── Pass fraîchement créé (QR à partager) ── */
  const [justCreated, setJustCreated] = useState<{ pass: GuestPassData; qrUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);

  /* ── Actions sur les passes ── */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [extendHours, setExtendHours] = useState<Record<string, number>>({});

  const loadPanel = useCallback(async () => {
    setLoading(true);
    try {
      const [resPasses, resZones] = await Promise.all([
        fetch('/api/guest-passes'),
        fetch('/api/zones'),
      ]);
      const dataPasses = await resPasses.json();
      const dataZones = await resZones.json();
      if (dataPasses.success) {
        setPasses((dataPasses.passes || []) as GuestPassData[]);
        setJournal((dataPasses.journal || []) as GuestJournalEntry[]);
        setZoneNames(dataPasses.zoneNames || {});
      } else {
        toast.error(dataPasses.error || 'Chargement des passes impossible');
      }
      if (dataZones.success) {
        setZones(
          (dataZones.zones || []).map((z: { id: string; name: string; icon: string }) => ({
            id: z.id,
            name: z.name,
            icon: z.icon,
          })),
        );
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  /* ── Tick 30 s pour les comptes à rebours ── */
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const toggleZone = (zoneId: string) => {
    setSelectedZoneIds((prev) =>
      prev.includes(zoneId) ? prev.filter((z) => z !== zoneId) : [...prev, zoneId],
    );
  };

  const createPass = async () => {
    if (creating) return;
    if (!guestName.trim()) {
      toast.error('Indiquez le nom de l\'invité');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/guest-passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: guestName.trim(),
          guestType,
          company: company.trim() || undefined,
          phone: phone.trim() || undefined,
          durationHours,
          allowedZoneIds: selectedZoneIds,
        }),
      });
      const data = await res.json();
      if (data.success && data.pass) {
        setJustCreated({ pass: data.pass as GuestPassData, qrUrl: data.qrUrl as string });
        setGuestName('');
        setGuestType('invite');
        setCompany('');
        setPhone('');
        setDurationHours(24);
        setSelectedZoneIds([]);
        setShowForm(false);
        toast.success(`Pass créé — valable ${durationHours} h`);
        void loadPanel();
      } else {
        toast.error(data.error || 'Création impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setCreating(false);
    }
  };

  const passAction = async (
    pass: GuestPassData,
    action: 'revoke' | 'extend',
    hours?: number,
  ) => {
    if (busyId) return;
    setBusyId(pass.id);
    try {
      const res = await fetch(`/api/guest-passes/${pass.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'revoke' ? { action: 'revoke' } : { action: 'extend', hours }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(
          action === 'revoke'
            ? `Pass de ${pass.guestName} révoqué — le QR ne fonctionne plus`
            : `Pass de ${pass.guestName} prolongé de ${hours} h`,
        );
        void loadPanel();
      } else {
        toast.error(data.error || 'Action impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setBusyId(null);
    }
  };

  const deletePass = async (pass: GuestPassData) => {
    if (busyId) return;
    setBusyId(pass.id);
    try {
      const res = await fetch(`/api/guest-passes/${pass.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast.success(`Pass de ${pass.guestName} supprimé (journal inclus)`);
        if (justCreated?.pass.id === pass.id) setJustCreated(null);
        void loadPanel();
      } else {
        toast.error(data.error || 'Suppression impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setBusyId(null);
    }
  };

  /* ── Export PNG 960px (même technique que CustomQR.tsx) ── */
  const downloadQr = () => {
    if (!justCreated) return;
    const svg = document.getElementById('qr-guest');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = async () => {
      const exportSize = 960;
      const quietZone = Math.round(exportSize * 0.08);
      const canvasSize = exportSize + quietZone * 2;
      const canvas = document.createElement('canvas');
      canvas.width = canvasSize;
      canvas.height = canvasSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // Fond blanc standard — indispensable pour la lecture par les téléphones
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasSize, canvasSize);
      ctx.drawImage(img, quietZone, quietZone, exportSize, exportSize);
      /* Badge QRdomotik harmonisé au centre (toléré par le niveau H) */
      drawQrBadge(ctx, await loadQrBadge(), canvasSize / 2, canvasSize / 2, Math.round(exportSize * 0.26));
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `qr-invite-${justCreated.pass.guestName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      a.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  const inputCls =
    'w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-[#e2e8f0] placeholder-[#64748b] focus:outline-none focus:border-[var(--accent-primary)]/40';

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

  const hasPasses = passes.length > 0;

  return (
    <div className="space-y-5">
      {/* ═══ AUCUNE PASSE : CTA d'accueil ═══ */}
      {!hasPasses && !justCreated && !showForm && (
        <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30">
              <UserPlus className="w-7 h-7 text-[var(--accent-primary)]" />
            </div>
            <div>
              <h3 className="font-serif text-lg font-semibold text-[#e2e8f0]">QR Invité</h3>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-[#94a3b8]">
                Donnez à vos invités, artisans et livreurs un QR temporaire (4 à 72 h) :
                à l&apos;arrivée, ils pointent « J&apos;entre », la famille reçoit un email
                immédiat, et le journal d&apos;entrée/sortie se remplit automatiquement.
                Vous révoquez le pass quand vous voulez.
              </p>
            </div>
            <Button
              onClick={() => setShowForm(true)}
              className="bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_20px_var(--accent-primary-glow)]"
            >
              <Plus className="w-4 h-4 mr-2" />
              Créer un premier pass invité
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ═══ PASS FRAÎCHEMENT CRÉÉ : QR + partage ═══ */}
      {justCreated && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="glass rounded-2xl inner-glow border-[var(--accent-primary)]/30">
            <CardContent className="p-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-serif text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-[var(--accent-primary)]" />
                    Pass de {justCreated.pass.guestName} prêt — montrez ou imprimez ce QR
                  </h3>
                  <p className="mt-1 text-xs text-[#94a3b8]">
                    Valable {DURATIONS.find((d) => d.hours === durationHours)?.label ?? '24 h'} —
                    expire le{' '}
                    {new Date(justCreated.pass.expiresAt).toLocaleString('fr-FR', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <button
                  onClick={() => setJustCreated(null)}
                  className="shrink-0 rounded-lg p-1.5 text-[#64748b] hover:bg-white/[0.06] hover:text-white"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="relative shrink-0 rounded-2xl bg-white p-4 shadow-lg shadow-black/20"
                >
                  <QRCodeLib id="qr-guest" value={justCreated.qrUrl} size={200} bgColor="#ffffff" fgColor="#04201c" level="H" />
                  <QrBadge widthPx={52} />
                </motion.div>
                <div className="w-full space-y-2.5">
                  <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/25 p-2.5">
                    <code className="flex-1 truncate font-mono text-xs text-[#94a3b8]">{justCreated.qrUrl}</code>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(justCreated.qrUrl);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      }}
                      className="shrink-0 rounded-md p-1.5 transition-colors hover:bg-white/[0.06]"
                      title="Copier le lien du pass"
                      aria-label="Copier le lien du pass"
                    >
                      {copied ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#34d399]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#64748b]" />
                      )}
                    </button>
                  </div>
                  <Button
                    onClick={downloadQr}
                    className="w-full bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_16px_var(--accent-primary-glow)] transition-all"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Télécharger PNG
                  </Button>
                  <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                    Envoyez le lien par SMS/WhatsApp ou imprimez le PNG : au scan, votre invité
                    pointe son arrivée et sa sortie — vous êtes prévenu à chaque étape.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* ═══ FORMULAIRE DE CRÉATION ═══ */}
      {showForm && (
        <Card className="glass rounded-2xl inner-glow border-white/[0.06]">
          <CardContent className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-serif text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[var(--accent-primary)]" />
                Nouveau pass invité
              </h3>
              {showForm && (
                <button
                  onClick={() => setShowForm(false)}
                  className="rounded-lg p-1.5 text-[#64748b] hover:bg-white/[0.06] hover:text-white"
                  aria-label="Fermer le formulaire"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Nom de l'invité (ex : Ibrahima)"
                  className={inputCls}
                  aria-label="Nom de l'invité"
                />
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Société (optionnel, ex : TechPlomb)"
                  className={inputCls}
                  aria-label="Société de l'invité"
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Téléphone (optionnel)"
                  className={inputCls}
                  aria-label="Téléphone de l'invité"
                />
                <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/25 px-2 py-1.5">
                  {GUEST_TYPES.map((t) => (
                    <button
                      key={t.value}
                      onClick={() => setGuestType(t.value)}
                      className={cn(
                        'flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition-all',
                        guestType === t.value
                          ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] border border-[var(--accent-primary)]/40'
                          : 'text-[#64748b] hover:text-[#94a3b8] border border-transparent',
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Durée */}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#94a3b8]">Durée de validité</p>
                <div className="flex gap-2">
                  {DURATIONS.map((d) => (
                    <button
                      key={d.hours}
                      onClick={() => setDurationHours(d.hours)}
                      className={cn(
                        'flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all',
                        durationHours === d.hours
                          ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                          : 'border-white/10 bg-black/25 text-[#94a3b8] hover:bg-white/[0.05]',
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Zones autorisées */}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#94a3b8]">
                  Zones autorisées {zones.length === 0 && '(créez d\'abord des zones)'}
                </p>
                {zones.length === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-xs text-[#64748b]">
                    Aucune zone dans votre foyer — le QR fonctionnera sans restriction de zone.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {zones.map((z) => {
                      const active = selectedZoneIds.includes(z.id);
                      return (
                        <button
                          key={z.id}
                          onClick={() => toggleZone(z.id)}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
                            active
                              ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                              : 'border-white/10 bg-black/25 text-[#94a3b8] hover:bg-white/[0.05]',
                          )}
                        >
                          {z.name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {zones.length > 0 && selectedZoneIds.length === 0 && (
                  <p className="mt-1.5 text-[11px] text-[#64748b]">
                    Aucune zone sélectionnée = toutes les zones autorisées.
                  </p>
                )}
              </div>

              <Button
                onClick={createPass}
                disabled={creating}
                className="w-full bg-gradient-gold text-[#04201c] font-semibold shadow-[0_0_20px_var(--accent-primary-glow)] py-5"
              >
                {creating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <QrCode className="w-4 h-4 mr-2" />}
                Générer le QR invité
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ═══ LISTE DES PASSES ═══ */}
      {hasPasses && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-sm font-semibold text-[#e2e8f0]">
              Pass du foyer
              <span className="ml-2 rounded-full bg-[var(--accent-primary)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-primary)]">
                {passes.length}
              </span>
            </h3>
            {!showForm && (
              <button
                onClick={() => setShowForm(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-primary)]/20"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau pass
              </button>
            )}
          </div>

          {passes.map((p) => {
            const badge = STATUS_BADGES[p.status];
            const zonesLabel = p.allowedZoneIds
              .map((id) => zoneNames[id])
              .filter(Boolean)
              .join(', ');
            const busy = busyId === p.id;
            const extendable = p.status !== 'revoque';
            const selectedExtend = extendHours[p.id] ?? 24;
            return (
              <div
                key={p.id}
                className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#e2e8f0]">{p.guestName}</span>
                      <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-bold text-[#94a3b8]">
                        {TYPE_LABELS[p.guestType] || 'Invité'}
                      </span>
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', badge.className)}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#94a3b8]">
                      {p.status === 'actif' && new Date(p.expiresAt).getTime() > now && (
                        <>
                          Expire dans{' '}
                          <span className="font-semibold text-[var(--accent-primary)]">
                            {formatRemaining(p.expiresAt, now)}
                          </span>{' '}
                        </>
                      )}
                      {(p.status === 'expire' || (p.status === 'actif' && new Date(p.expiresAt).getTime() <= now)) &&
                        'Pass expiré '}
                      {p.status === 'revoque' && 'Pass révoqué '}
                      —{' '}
                      {new Date(p.expiresAt).toLocaleString('fr-FR', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {p.company ? ` · ${p.company}` : ''}
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748b]">
                      {zonesLabel ? `Zones : ${zonesLabel}` : 'Toutes les zones'}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {p.status === 'actif' && (
                      <button
                        onClick={() => void passAction(p, 'revoke')}
                        disabled={busy}
                        className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-400 transition-colors hover:bg-rose-500/20 disabled:opacity-40"
                        title="Invalider immédiatement ce QR"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Révoquer
                      </button>
                    )}
                    {extendable && (
                      <div className="flex items-center gap-1">
                        <select
                          value={selectedExtend}
                          onChange={(e) => setExtendHours({ ...extendHours, [p.id]: Number(e.target.value) })}
                          className="rounded-lg border border-white/10 bg-black/25 px-1.5 py-1.5 text-[11px] text-[#94a3b8] focus:outline-none"
                          aria-label="Durée de prolongation"
                        >
                          {EXTEND_OPTIONS.map((o) => (
                            <option key={o.hours} value={o.hours} className="bg-[#0d0b1a]">
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => void passAction(p, 'extend', selectedExtend)}
                          disabled={busy}
                          className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-primary)]/20 disabled:opacity-40"
                          title="Prolonger la validité"
                        >
                          <Clock4 className="w-3.5 h-3.5" />
                          Prolonger
                        </button>
                      </div>
                    )}
                    <button
                      onClick={() => void deletePass(p)}
                      disabled={busy}
                      className="rounded-lg p-1.5 text-[#64748b] transition-colors hover:bg-rose-500/10 hover:text-rose-400 disabled:opacity-40"
                      title="Supprimer le pass et son journal"
                      aria-label={`Supprimer le pass de ${p.guestName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══ JOURNAL D'ENTRÉE/SORTIE ═══ */}
      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
        <p className="mb-3 text-sm font-semibold text-[#e2e8f0] flex items-center gap-2">
          <DoorOpen className="w-4 h-4 text-[var(--accent-primary)]" />
          Journal d&apos;entrée/sortie
        </p>
        {journal.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#64748b]">
            Rien pour l&apos;instant — les entrées et sorties de vos invités apparaîtront ici.
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10">
            <ul className="space-y-2">
              {journal.map((l) => (
                <li
                  key={l.id}
                  className="flex items-start gap-2.5 rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2.5 text-xs"
                >
                  <span className="mt-0.5 shrink-0">
                    {l.type === 'arrival' && <LogIn className="w-3.5 h-3.5 text-emerald-400" />}
                    {l.type === 'departure' && <LogOut className="w-3.5 h-3.5 text-[#94a3b8]" />}
                    {l.type === 'note' && <StickyNote className="w-3.5 h-3.5 text-amber-400" />}
                  </span>
                  <span className="min-w-0 flex-1 leading-relaxed text-[#cbd5e1]">
                    {l.type === 'arrival' && (
                      <>
                        <span className="font-semibold text-[#e2e8f0]">{l.guestName}</span> est entré(e) à{' '}
                        <span className="font-semibold text-emerald-400">{hhmm(l.createdAt)}</span>
                      </>
                    )}
                    {l.type === 'departure' && (
                      <>
                        <span className="font-semibold text-[#e2e8f0]">{l.guestName}</span> est sorti(e) à{' '}
                        <span className="font-semibold text-[#94a3b8]">{hhmm(l.createdAt)}</span>
                      </>
                    )}
                    {l.type === 'note' && (
                      <>
                        <span className="font-semibold text-[#e2e8f0]">{l.guestName}</span> : « {l.note} »
                      </>
                    )}
                    <span className="text-[#64748b]"> · {dayLabel(l.createdAt)}{hhmm(l.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
