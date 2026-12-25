'use client';

/* ═══════════════════════════════════════════════════════════════
   PANNEAU ADMIN — gestion du système depuis le QR personnel du
   PROPRIÉTAIRE (plein écran, pensé téléphone).

   Ouvrit par le bouton « Mode Admin » de la page /m/<token> quand
   le membre scanné est le propriétaire du foyer. Permet de :
     • voir l'état du système (foyer, zones, membres, messages) ;
     • renommer les zones (les QR imprimés continuent de marcher) ;
     • renommer / activer / désactiver les membres de la famille ;
     • régénérer le QR personnel d'un membre (QR perdu/compro­mis) ;
     • régler le foyer : nom, contacts, template QR, mode nuit.

   Toutes les actions passent par /api/admin/qr — le serveur
   revérifie le statut propriétaire à CHAQUE requête. Les données
   fraîches sont rechargées après chaque modification et le parent
   est notifié (onDataChanged) pour rafraîchir la page sous-jacente.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  DoorOpen,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { MemberAvatar } from '@/components/scan/family-widgets';
import { Switch } from '@/components/ui/switch';

/* ── Types du payload /api/admin/qr ── */
interface AdminZone {
  id: string;
  name: string;
  qrCode: string;
  icon: string;
  color: string | null;
  createdAt: string;
  messageCount: number;
  scanCount: number;
}

interface AdminMember {
  id: string;
  name: string;
  role: string;
  avatarColor: string | null;
  email: string | null;
  isActive: boolean;
  hasQrToken: boolean;
  isMe: boolean;
}

interface AdminPayload {
  success: boolean;
  owner: { memberId: string; name: string };
  household: {
    id: string;
    name: string;
    contactEmail: string | null;
    contactPhone: string | null;
    templateSlug: string;
    isQuietMode: boolean;
    subscriptionPlan: string;
    messageCount: number;
  };
  zones: AdminZone[];
  members: AdminMember[];
  stats: { zones: number; membersTotal: number; membersActive: number; messages: number };
}

interface RegenResult {
  name: string;
  qrUrl: string;
}

const ROLE_LABELS: Record<string, string> = {
  Parent: 'Parent',
  Child: 'Enfant',
  Elderly: 'Personne âgée',
  Other: 'Autre',
};

/* ── Sous-composants ── */

function SectionCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-4 backdrop-blur-xl sm:p-5">
      <h2 className="mb-3.5 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[#d4a853]">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function StatTile({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3 py-3 text-center backdrop-blur-xl">
      <p className="text-xl font-bold text-white">{value}</p>
      <p className="mt-0.5 text-[11px] font-medium text-white/50">{label}</p>
    </div>
  );
}

function FieldInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-semibold text-white/60">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.06] px-3.5 text-sm font-medium text-white placeholder:text-white/30 focus:border-[#d4a853]/60 focus:outline-none focus:ring-1 focus:ring-[#d4a853]/40 disabled:opacity-50"
      />
    </label>
  );
}

/* ════════════════════════ Panneau principal ════════════════════════ */

export function AdminPanel({
  token,
  onClose,
  onDataChanged,
}: {
  token: string;
  onClose: () => void;
  onDataChanged: () => void;
}) {
  const [data, setData] = useState<AdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  /* Formulaire foyer */
  const [hhName, setHhName] = useState('');
  const [hhEmail, setHhEmail] = useState('');
  const [hhPhone, setHhPhone] = useState('');
  const [hhDirty, setHhDirty] = useState(false);
  const [hhSaving, setHhSaving] = useState(false);

  /* Édition en ligne zone / membre */
  const [editZoneId, setEditZoneId] = useState<string | null>(null);
  const [editZoneName, setEditZoneName] = useState('');
  const [editMemberId, setEditMemberId] = useState<string | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberRole, setEditMemberRole] = useState('Parent');
  const [busy, setBusy] = useState<string | null>(null);
  const [regen, setRegen] = useState<RegenResult | null>(null);
  const [offline, setOffline] = useState(false);

  /* DÉCONNEXION — ferme la session Maellis du propriétaire sur cet
     appareil : retour à l'accueil en remplaçant l'entrée d'historique
     (le portail personnel /m/<token> n'est plus reachable par « Retour ») */
  const handleLogout = useCallback(() => {
    if (!window.confirm('Se déconnecter de Maellis sur cet appareil ?')) return;
    window.location.replace('/');
  }, []);

  /* Chargement des données admin */
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`/api/admin/qr?token=${encodeURIComponent(token)}`);
      const json = (await res.json().catch(() => ({}))) as AdminPayload & { error?: string };
      if (res.ok && json.success) {
        setData(json);
        setHhName(json.household.name);
        setHhEmail(json.household.contactEmail ?? '');
        setHhPhone(json.household.contactPhone ?? '');
        setHhDirty(false);
        setOffline(false);
      } else {
        setLoadError(json.error || 'Chargement impossible');
      }
    } catch {
      setLoadError('Connexion impossible — réessayez');
      setOffline(!navigator.onLine);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  /* Exécution d'une action admin avec feedback + rechargement */
  const runAction = useCallback(
    async (
      key: string,
      body: Record<string, unknown>,
      successMsg: string
    ): Promise<Record<string, unknown> | null> => {
      if (!navigator.onLine) {
        toast.error('Indisponible hors-ligne — reconnectez-vous');
        return null;
      }
      setBusy(key);
      try {
        const res = await fetch(`/api/admin/qr?token=${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
          success?: boolean;
          error?: string;
        };
        if (res.ok && json.success) {
          toast.success(successMsg);
          await load();
          onDataChanged();
          return json;
        }
        toast.error(json.error || 'Action impossible');
        return null;
      } catch {
        toast.error('Connexion impossible');
        return null;
      } finally {
        setBusy(null);
      }
    },
    [token, load, onDataChanged]
  );

  /* ── États de chargement / erreur ── */
  if (loading) {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#07050f]">
        <Loader2 className="h-8 w-8 animate-spin text-[#d4a853]" aria-label="Chargement du mode admin" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#07050f] p-6">
        <div className="w-full max-w-sm rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
          {offline ? (
            <WifiOff className="mx-auto mb-3 h-10 w-10 text-amber-300" aria-hidden />
          ) : (
            <Lock className="mx-auto mb-3 h-10 w-10 text-[#ff7a59]" aria-hidden />
          )}
          <h2 className="mb-1 text-lg font-bold text-white">Mode admin indisponible</h2>
          <p className="mb-5 text-sm leading-relaxed text-white/60">{loadError}</p>
          <button
            onClick={() => void load()}
            className="mb-2.5 h-11 w-full rounded-xl bg-[#d4a853]/15 text-sm font-semibold text-[#d4a853] transition-colors hover:bg-[#d4a853]/25"
          >
            Réessayer
          </button>
          <button
            onClick={onClose}
            className="h-11 w-full rounded-xl border border-white/10 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
          >
            Retour
          </button>
        </div>
      </div>
    );
  }

  const activeZones = data.zones;

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-[#07050f]">
      {/* ── En-tête collant ── */}
      <header className="sticky top-0 z-10 border-b border-white/[0.06] bg-[#07050f]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-white/70 transition-colors hover:bg-white/5"
            aria-label="Fermer le mode admin"
          >
            <X className="h-4.5 w-4.5" />
          </button>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-[#d4a853]" aria-hidden />
            <h1 className="text-sm font-bold tracking-wide text-white">Mode Admin</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="hidden rounded-full border border-[#d4a853]/30 bg-[#d4a853]/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#d4a853] sm:block">
              Propriétaire
            </span>
            <button
              onClick={handleLogout}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 text-[11px] font-bold text-rose-300 transition-colors hover:bg-rose-500/20"
              aria-label="Se déconnecter de Maellis"
            >
              <LogOut className="h-4 w-4" />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 pb-16 pt-5">
        {/* ── Héro foyer ── */}
        <div className="mb-4 rounded-3xl border border-[#d4a853]/20 bg-gradient-to-br from-[#d4a853]/[0.10] to-transparent p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#d4a853]/15">
              <Building2 className="h-5.5 w-5.5 text-[#d4a853]" aria-hidden />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-white">{data.household.name}</h2>
              <p className="text-xs text-white/55">
                Gérez votre maison depuis ce téléphone
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            <StatTile value={data.stats.zones} label="Zones" />
            <StatTile value={`${data.stats.membersActive}/${data.stats.membersTotal}`} label="Membres" />
            <StatTile value={data.stats.messages} label="Messages" />
            <StatTile
              value={data.household.subscriptionPlan === 'free' ? 'Free' : data.household.subscriptionPlan}
              label="Formule"
            />
          </div>
        </div>

        {offline && (
          <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-400/[0.08] px-4 py-3">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
            <p className="text-xs font-medium text-amber-100/90">
              Mode hors-ligne — les modifications sont désactivées.
            </p>
          </div>
        )}

        <div className="space-y-4">
          {/* ── RÉGLAGES DU FOYER ── */}
          <SectionCard icon={<Building2 className="h-4 w-4" aria-hidden />} title="Réglages du foyer">
            <div className="space-y-3">
              <FieldInput
                label="Nom du foyer"
                value={hhName}
                onChange={(v) => {
                  setHhName(v);
                  setHhDirty(true);
                }}
                placeholder="Ex. Villa Maellis"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldInput
                  label="Email de contact"
                  type="email"
                  value={hhEmail}
                  onChange={(v) => {
                    setHhEmail(v);
                    setHhDirty(true);
                  }}
                  placeholder="contact@maison.com"
                />
                <FieldInput
                  label="Téléphone de contact"
                  type="tel"
                  value={hhPhone}
                  onChange={(v) => {
                    setHhPhone(v);
                    setHhDirty(true);
                  }}
                  placeholder="+221 …"
                />
              </div>

              {/* Template des pages QR */}
              <div>
                <span className="mb-1.5 block text-[12px] font-semibold text-white/60">
                  Template des pages QR
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { slug: 'nexus-modern', label: 'Luxe', desc: 'Photo + halos' },
                    { slug: 'dark', label: 'Dark', desc: 'Fond noir pur' },
                  ].map((t) => {
                    const active = data.household.templateSlug === t.slug;
                    return (
                      <button
                        key={t.slug}
                        disabled={busy !== null || offline}
                        onClick={() =>
                          void runAction(
                            `template-${t.slug}`,
                            { action: 'update-household', templateSlug: t.slug },
                            `Template ${t.label} activé — effet au prochain scan`
                          )
                        }
                        className={`rounded-xl border p-3 text-left transition-all disabled:opacity-50 ${
                          active
                            ? 'border-[#d4a853]/60 bg-[#d4a853]/10'
                            : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.07]'
                        }`}
                      >
                        <span
                          className={`block text-sm font-bold ${active ? 'text-[#d4a853]' : 'text-white/85'}`}
                        >
                          {t.label}
                        </span>
                        <span className="block text-[11px] text-white/45">{t.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode nuit */}
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
                <div className="flex items-center gap-2.5">
                  <Moon className="h-4 w-4 text-white/60" aria-hidden />
                  <div>
                    <p className="text-sm font-semibold text-white/85">Mode nuit</p>
                    <p className="text-[11px] text-white/45">Ambiance calme dans toute la maison</p>
                  </div>
                </div>
                <Switch
                  checked={data.household.isQuietMode}
                  disabled={busy !== null || offline}
                  onCheckedChange={(checked) =>
                    void runAction(
                      'quiet-mode',
                      { action: 'update-household', isQuietMode: checked },
                      checked ? 'Mode nuit activé' : 'Mode nuit désactivé'
                    )
                  }
                  aria-label="Mode nuit"
                />
              </div>

              <button
                disabled={!hhDirty || hhSaving || busy !== null || offline}
                onClick={async () => {
                  setHhSaving(true);
                  const ok = await runAction(
                    'household-form',
                    {
                      action: 'update-household',
                      name: hhName,
                      contactEmail: hhEmail,
                      contactPhone: hhPhone,
                    },
                    'Réglages du foyer enregistrés'
                  );
                  setHhSaving(false);
                  if (ok) setHhDirty(false);
                }}
                className="h-12 w-full rounded-xl bg-[#d4a853] text-sm font-bold text-[#231a05] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {hhSaving ? (
                  <Loader2 className="mx-auto h-4.5 w-4.5 animate-spin" aria-hidden />
                ) : (
                  'Enregistrer les réglages'
                )}
              </button>
            </div>
          </SectionCard>

          {/* ── ZONES & QR ── */}
          <SectionCard icon={<DoorOpen className="h-4 w-4" aria-hidden />} title={`Zones & QR (${activeZones.length})`}>
            <div className="space-y-2.5">
              {activeZones.map((zone) => {
                const editing = editZoneId === zone.id;
                return (
                  <div
                    key={zone.id}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3"
                  >
                    {editing ? (
                      <div className="flex items-center gap-2">
                        <input
                          value={editZoneName}
                          autoFocus
                          maxLength={50}
                          onChange={(e) => setEditZoneName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && editZoneName.trim()) {
                              void runAction(
                                `zone-${zone.id}`,
                                { action: 'rename-zone', zoneId: zone.id, name: editZoneName.trim() },
                                'Zone renommée'
                              ).then((ok) => {
                                if (ok) setEditZoneId(null);
                              });
                            }
                            if (e.key === 'Escape') setEditZoneId(null);
                          }}
                          className="h-10 min-w-0 flex-1 rounded-xl border border-[#d4a853]/50 bg-white/[0.06] px-3 text-sm font-medium text-white focus:outline-none"
                          aria-label="Nouveau nom de la zone"
                        />
                        <button
                          disabled={!editZoneName.trim() || busy !== null}
                          onClick={() =>
                            void runAction(
                              `zone-${zone.id}`,
                              { action: 'rename-zone', zoneId: zone.id, name: editZoneName.trim() },
                              'Zone renommée'
                            ).then((ok) => {
                              if (ok) setEditZoneId(null);
                            })
                          }
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4a853]/15 text-[#d4a853] disabled:opacity-40"
                          aria-label="Valider le nouveau nom"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setEditZoneId(null)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60"
                          aria-label="Annuler"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white"
                          style={{ backgroundColor: `${zone.color || '#d4a853'}33` }}
                          aria-hidden
                        >
                          {zone.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-white/90">{zone.name}</p>
                          <p className="truncate text-[11px] text-white/40">
                            {zone.messageCount} message{zone.messageCount > 1 ? 's' : ''} ·{' '}
                            {zone.scanCount} scan{zone.scanCount > 1 ? 's' : ''}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            setEditZoneId(zone.id);
                            setEditZoneName(zone.name);
                          }}
                          disabled={busy !== null || offline}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60 transition-colors hover:bg-white/5 disabled:opacity-40"
                          aria-label={`Renommer la zone ${zone.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <a
                          href={`/scan/${zone.qrCode}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60 transition-colors hover:bg-white/5"
                          aria-label={`Ouvrir le portail ${zone.name}`}
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
              <p className="px-1 pt-1 text-[11px] leading-relaxed text-white/35">
                Renommer une zone ne change pas son QR : les codes déjà imprimés continuent de
                fonctionner.
              </p>
            </div>
          </SectionCard>

          {/* ── FAMILLE ── */}
          <SectionCard icon={<Users className="h-4 w-4" aria-hidden />} title={`Famille (${data.members.length})`}>
            <div className="space-y-2.5">
              {data.members.map((m) => {
                const editing = editMemberId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`rounded-2xl border p-3 transition-all ${
                      m.isActive ? 'border-white/[0.08] bg-white/[0.03]' : 'border-white/[0.05] bg-white/[0.015] opacity-60'
                    }`}
                  >
                    {editing ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            value={editMemberName}
                            autoFocus
                            maxLength={50}
                            onChange={(e) => setEditMemberName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setEditMemberId(null);
                            }}
                            className="h-10 min-w-0 flex-1 rounded-xl border border-[#d4a853]/50 bg-white/[0.06] px-3 text-sm font-medium text-white focus:outline-none"
                            aria-label="Nouveau nom du membre"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(ROLE_LABELS).map(([value, label]) => (
                            <button
                              key={value}
                              onClick={() => setEditMemberRole(value)}
                              className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors ${
                                editMemberRole === value
                                  ? 'bg-[#d4a853]/20 text-[#d4a853]'
                                  : 'bg-white/[0.05] text-white/55'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <button
                            disabled={!editMemberName.trim() || busy !== null}
                            onClick={() =>
                              void runAction(
                                `member-${m.id}`,
                                {
                                  action: 'rename-member',
                                  memberId: m.id,
                                  name: editMemberName.trim(),
                                  role: editMemberRole,
                                },
                                'Membre mis à jour'
                              ).then((ok) => {
                                if (ok) setEditMemberId(null);
                              })
                            }
                            className="h-10 flex-1 rounded-xl bg-[#d4a853]/15 text-xs font-bold text-[#d4a853] disabled:opacity-40"
                          >
                            Enregistrer
                          </button>
                          <button
                            onClick={() => setEditMemberId(null)}
                            className="h-10 flex-1 rounded-xl border border-white/10 text-xs font-semibold text-white/60"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <MemberAvatar
                          name={m.name}
                          avatarColor={m.avatarColor || '#d4a853'}
                          avatarUrl={null}
                          className="h-10 w-10 shrink-0 text-sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-white/90">{m.name}</p>
                            {m.isMe && (
                              <span className="shrink-0 rounded-full bg-[#d4a853]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#d4a853]">
                                Vous
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-white/45">
                            {ROLE_LABELS[m.role] ?? m.role}
                            {m.email ? ` · ${m.email}` : ''}
                            {!m.hasQrToken && ' · pas de QR'}
                          </p>
                        </div>
                        <Switch
                          checked={m.isActive}
                          disabled={busy !== null || offline || m.isMe}
                          onCheckedChange={(checked) =>
                            void runAction(
                              `member-${m.id}`,
                              { action: 'toggle-member', memberId: m.id, isActive: checked },
                              checked ? `${m.name} réactivé(e)` : `${m.name} désactivé(e)`
                            )
                          }
                          aria-label={m.isActive ? `Désactiver ${m.name}` : `Réactiver ${m.name}`}
                        />
                        <button
                          onClick={() => {
                            setEditMemberId(m.id);
                            setEditMemberName(m.name);
                            setEditMemberRole(ROLE_LABELS[m.role] ? m.role : 'Other');
                          }}
                          disabled={busy !== null || offline}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60 transition-colors hover:bg-white/5 disabled:opacity-40"
                          aria-label={`Renommer ${m.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          disabled={busy !== null || offline || !m.hasQrToken}
                          onClick={() => {
                            if (
                              !window.confirm(
                                `Régénérer le QR personnel de ${m.name} ? L'ancien QR ne marchera plus — il faudra réimprimer.`
                              )
                            ) {
                              return;
                            }
                            void runAction(
                              `regen-${m.id}`,
                              { action: 'regen-member-qr', memberId: m.id },
                              'QR personnel régénéré'
                            ).then((json) => {
                              const url = json?.qrUrl;
                              if (typeof url === 'string') setRegen({ name: m.name, qrUrl: url });
                            });
                          }}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/60 transition-colors hover:bg-white/5 disabled:opacity-40"
                          aria-label={`Régénérer le QR de ${m.name}`}
                          title="Régénérer le QR personnel"
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              <p className="px-1 pt-1 text-[11px] leading-relaxed text-white/35">
                Désactiver un membre refuse instantanément son QR personnel (il ne peut plus
                s'identifier). Votre propre carte ne peut pas être désactivée ici.
              </p>
            </div>
          </SectionCard>
        </div>

        {/* ── DÉCONNEXION — fermer la session admin sur cet appareil ── */}
        <div className="mt-6 rounded-3xl border border-rose-500/25 bg-rose-500/[0.06] p-4">
          <button
            onClick={handleLogout}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 text-sm font-bold text-rose-200 transition-colors hover:bg-rose-500/25"
          >
            <LogOut className="h-5 w-5" />
            Déconnexion
          </button>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-white/40">
            Ferme votre session Maellis sur cet appareil — vos QR restent actifs.
          </p>
        </div>
      </main>

      {/* ── Modal QR régénéré ── */}
      {regen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="QR régénéré"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#d4a853]/25 bg-[#0d0a1a] p-5 text-center">
            <h3 className="mb-1 text-base font-bold text-white">QR régénéré — {regen.name}</h3>
            <p className="mb-4 text-xs leading-relaxed text-white/55">
              L'ancien QR ne fonctionne plus. Imprimez le nouveau lien et collez-le sur l'objet
              (badge, porte, carnet) de {regen.name}.
            </p>
            <div className="mb-3 break-all rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left text-[11px] leading-relaxed text-[#d4a853]">
              {regen.qrUrl}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  void navigator.clipboard
                    .writeText(regen.qrUrl)
                    .then(() => toast.success('Lien copié'))
                    .catch(() => toast.error('Copie impossible'));
                }}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#d4a853]/15 text-xs font-bold text-[#d4a853]"
              >
                <Copy className="h-3.5 w-3.5" />
                Copier le lien
              </button>
              <button
                onClick={() => setRegen(null)}
                className="h-11 flex-1 rounded-xl border border-white/10 text-xs font-semibold text-white/70"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
