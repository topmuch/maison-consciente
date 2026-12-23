'use client';

/* ═══════════════════════════════════════════════════════════════
   VIE PRATIQUE — module dashboard (5 onglets)

   Ce que le foyer remplit ici sort sur les QR :
   • 🏠 Adresses      → QR salon, onglet « Adresses » (bonnes adresses)
   • 🚨 Urgence       → carte SOS du portail (propriétaire, gardien…)
   • 🔧 Dépannage     → QR salon, onglet « Dépannage » (FAQ pré-remplie
                        + éditable, 2-3 manipulations avant le technicien)
   • 🧹 Checklists    → QR des pièces (ménage/rangement, « fait le … »)
   • 🛒 Favoris       → QR cuisine, boutons rapides « il manque … »
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import { AppliancesTab, type ApplianceRow } from '@/components/life-hub/appliances-tab';
import {
  Check,
  ChevronDown,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';

/* ── Types ── */
interface ProxPlace {
  id: string;
  name: string;
  category: string;
  address: string | null;
  phone: string | null;
  hours: string | null;
  note: string | null;
}
interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  type: string;
}
interface TroubTip {
  id: string;
  problem: string;
  steps: string;
  category: string;
}
interface RoomTaskItem {
  id: string;
  zoneId: string | null;
  zoneName: string;
  title: string;
  frequency: string;
  customDays: number | null;
  lastDoneAt: string | null;
}
interface ShoppingFav {
  id: string;
  name: string;
  unit: string;
  category: string;
}
interface ZoneLite {
  id: string;
  name: string;
}

type TabKey = 'adresses' | 'urgence' | 'depannage' | 'taches' | 'favoris' | 'garanties';

const TABS: Array<{ key: TabKey; label: string; icon: React.ElementType }> = [
  { key: 'adresses', label: 'Adresses', icon: MapPin },
  { key: 'urgence', label: 'Urgence', icon: Phone },
  { key: 'depannage', label: 'Dépannage', icon: Wrench },
  { key: 'taches', label: 'Checklists', icon: Sparkles },
  { key: 'favoris', label: 'Favoris', icon: ShoppingCart },
  { key: 'garanties', label: 'Garanties', icon: ShieldCheck },
];

const PLACE_CATS = ['restaurant', 'pharmacie', 'livraison', 'taxi', 'supermarché', 'autre'];
const PLACE_CAT_EMOJI: Record<string, string> = {
  restaurant: '🍽️',
  pharmacie: '💊',
  livraison: '🛵',
  taxi: '🚕',
  'supermarché': '🛒',
  autre: '📍',
};
const TIP_CATS = ['tv', 'wifi', 'courant', 'eau', 'clim', 'autre'];
const TIP_CAT_EMOJI: Record<string, string> = {
  tv: '📺',
  wifi: '📶',
  courant: '⚡',
  eau: '💧',
  clim: '❄️',
  autre: '🔧',
};
const CONTACT_TYPES = [
  { value: 'emergency', label: 'Urgence (propriétaire, gardien…)' },
  { value: 'service', label: 'Service (plombier, électricien…)' },
  { value: 'family', label: 'Famille / voisin' },
];
const UNITS = ['pièce', 'kg', 'litre', 'pack', 'boîte', 'sachet'];
const FREQUENCIES = [
  { value: 'daily', label: 'Quotidien' },
  { value: 'weekly', label: 'Hebdo' },
  { value: 'custom', label: 'Personnalisé' },
];

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const inputCls =
  'w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-teal-400/40';
const btnPrimary =
  'flex h-10 items-center justify-center gap-1.5 rounded-xl bg-teal-500/20 px-4 text-xs font-bold text-teal-300 transition-colors hover:bg-teal-500/30 disabled:opacity-40';
const btnGhost =
  'flex h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-white/60 transition-colors hover:text-white';

/* ═══════════════════════════ Composant ═══════════════════════════ */
export function LifeHubView() {
  const [tab, setTab] = useState<TabKey>('adresses');
  const [loading, setLoading] = useState(true);
  const [places, setPlaces] = useState<ProxPlace[]>([]);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [tips, setTips] = useState<TroubTip[]>([]);
  const [tasks, setTasks] = useState<RoomTaskItem[]>([]);
  const [favorites, setFavorites] = useState<ShoppingFav[]>([]);
  const [appliances, setAppliances] = useState<ApplianceRow[]>([]);
  const [zones, setZones] = useState<ZoneLite[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/life-hub');
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setPlaces(data.places ?? []);
        setContacts(data.contacts ?? []);
        setTips(data.tips ?? []);
        setTasks(data.tasks ?? []);
        setFavorites(data.favorites ?? []);
        setAppliances(data.appliances ?? []);
        setZones(data.zones ?? []);
      }
    } catch {
      toast.error('Chargement impossible');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (payload: Record<string, unknown>, successMsg?: string) => {
      try {
        const res = await fetch('/api/life-hub', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          toast.error(data?.error ?? 'Enregistrement impossible');
          return false;
        }
        if (successMsg) toast.success(successMsg);
        await load();
        return true;
      } catch {
        toast.error('Erreur réseau');
        return false;
      }
    },
    [load],
  );

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 min-[1400px]:p-6">
      {/* ─── Header ─── */}
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#e2e8f0]">Vie pratique</h1>
        <p className="mt-1 text-sm text-[#64748b]">
          Bonnes adresses, contacts d&apos;urgence, dépannage express, checklists des pièces et
          favoris de courses — tout ce que vous remplissez ici sort automatiquement sur les QR des
          pièces.
        </p>
      </div>

      {/* ─── Onglets ─── */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors ${
              tab === t.key
                ? 'bg-teal-500/20 text-teal-300 border border-teal-400/30'
                : 'bg-white/[0.04] text-white/55 border border-white/10 hover:text-white/80'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {tab === 'adresses' && <PlacesTab places={places} post={post} />}
            {tab === 'urgence' && <UrgenceTab contacts={contacts} post={post} />}
            {tab === 'depannage' && <DepannageTab tips={tips} post={post} />}
            {tab === 'taches' && <TachesTab tasks={tasks} zones={zones} post={post} />}
            {tab === 'favoris' && <FavorisTab favorites={favorites} post={post} />}
            {tab === 'garanties' && <AppliancesTab appliances={appliances} post={post} />}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
}

type PostFn = (payload: Record<string, unknown>, successMsg?: string) => Promise<boolean>;

/* ═══════════════ 1. ADRESSES — bonnes adresses à proximité ═══════════════ */
function PlacesTab({ places, post }: { places: ProxPlace[]; post: PostFn }) {
  const empty = { name: '', category: 'restaurant', address: '', phone: '', hours: '', note: '', id: undefined as string | undefined };
  const [draft, setDraft] = useState<typeof empty>(empty);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const save = async () => {
    if (!draft.name.trim()) {
      toast.error('Le nom est requis');
      return;
    }
    setSaving(true);
    const ok = await post(
      {
        action: 'save-place',
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          name: draft.name,
          category: draft.category,
          address: draft.address || null,
          phone: draft.phone || null,
          hours: draft.hours || null,
          note: draft.note || null,
        },
      },
      'Adresse enregistrée ✅',
    );
    setSaving(false);
    if (ok) {
      setDraft(empty);
      setEditing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-white/45">
        Affichées sur le <b className="text-white/70">QR du salon</b> (onglet « Adresses ») — les
        invités trouvent la pharmacie la plus proche ou commandent un taxi sans vous appeler.
      </p>

      {/* Formulaire */}
      <div className="glass rounded-2xl inner-glow p-4">
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-white/50">
          {editing ? '✏️ Modifier l\u2019adresse' : '➕ Nouvelle adresse'}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            className={inputCls}
            placeholder="Nom (ex: Pharmacie Ndar)"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <select
            className={inputCls}
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          >
            {PLACE_CATS.map((c) => (
              <option key={c} value={c} className="bg-[#14111f]">
                {PLACE_CAT_EMOJI[c]} {c}
              </option>
            ))}
          </select>
          <input
            className={inputCls}
            placeholder="Adresse (ex: Blvd Sokololo, près du marché)"
            value={draft.address}
            onChange={(e) => setDraft({ ...draft, address: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Téléphone (ex: +221 77 000 00 00)"
            value={draft.phone}
            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Horaires (ex: 08h–22h, 7j/7)"
            value={draft.hours}
            onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Note (ex: livraison gratuite dès 5000 F)"
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {editing ? 'Enregistrer' : 'Ajouter'}
          </button>
          {editing && (
            <button
              onClick={() => {
                setDraft(empty);
                setEditing(false);
              }}
              className={btnGhost}
            >
              Annuler
            </button>
          )}
        </div>
      </div>

      {/* Liste groupée par catégorie */}
      {places.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
          Aucune adresse pour l&apos;instant — ajoutez la pharmacie, le restaurant et le taxi de confiance.
        </div>
      ) : (
        PLACE_CATS.map((cat) => {
          const group = places.filter((p) => p.category === cat);
          if (group.length === 0) return null;
          return (
            <div key={cat}>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/45">
                {PLACE_CAT_EMOJI[cat]} {cat}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {group.map((p) => (
                  <div
                    key={p.id}
                    className="glass rounded-2xl inner-glow border-white/[0.06] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{p.name}</p>
                        {p.address && <p className="truncate text-[11px] text-white/50">{p.address}</p>}
                        {p.hours && <p className="text-[11px] text-white/40">🕒 {p.hours}</p>}
                        {p.note && <p className="mt-0.5 text-[11px] italic text-teal-300/70">{p.note}</p>}
                        {p.phone && (
                          <a href={`tel:${p.phone}`} className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-300 hover:underline">
                            <Phone className="h-3 w-3" /> {p.phone}
                          </a>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          onClick={() => {
                            setDraft({
                              id: p.id,
                              name: p.name,
                              category: p.category,
                              address: p.address ?? '',
                              phone: p.phone ?? '',
                              hours: p.hours ?? '',
                              note: p.note ?? '',
                            });
                            setEditing(true);
                          }}
                          className="rounded-lg p-1.5 text-white/40 hover:text-teal-300"
                          aria-label={`Modifier ${p.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => void post({ action: 'delete-place', id: p.id }, 'Adresse supprimée')}
                          className="rounded-lg p-1.5 text-white/40 hover:text-rose-400"
                          aria-label={`Supprimer ${p.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

/* ═══════════════ 2. URGENCE — contacts (carte SOS du portail) ═══════════════ */
function UrgenceTab({ contacts, post }: { contacts: EmergencyContact[]; post: PostFn }) {
  const empty = { name: '', phone: '', type: 'emergency', id: undefined as string | undefined };
  const [draft, setDraft] = useState<typeof empty>(empty);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const save = async () => {
    if (!draft.name.trim() || draft.phone.trim().length < 3) {
      toast.error('Nom et téléphone requis');
      return;
    }
    setSaving(true);
    const ok = await post(
      {
        action: 'save-contact',
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          name: draft.name,
          phone: draft.phone,
          type: draft.type,
        },
      },
      'Contact enregistré ✅',
    );
    setSaving(false);
    if (ok) {
      setDraft(empty);
      setEditing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-white/45">
        Ces contacts apparaissent sur la <b className="text-white/70">carte SOS du portail</b> (tous
        les QR) — un invité peut joindre le propriétaire ou le gardien en un tap.
      </p>

      <div className="glass rounded-2xl inner-glow p-4">
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-white/50">
          {editing ? '✏️ Modifier le contact' : '➕ Nouveau contact'}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            className={inputCls}
            placeholder="Nom (ex: M. Fall, gardien)"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Téléphone (ex: +221 77 000 00 00)"
            value={draft.phone}
            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            inputMode="tel"
          />
          <select
            className={inputCls}
            value={draft.type}
            onChange={(e) => setDraft({ ...draft, type: e.target.value })}
          >
            {CONTACT_TYPES.map((t) => (
              <option key={t.value} value={t.value} className="bg-[#14111f]">
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {editing ? 'Enregistrer' : 'Ajouter'}
          </button>
          {editing && (
            <button
              onClick={() => {
                setDraft(empty);
                setEditing(false);
              }}
              className={btnGhost}
            >
              Annuler
            </button>
          )}
        </div>
      </div>

      {contacts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
          Aucun contact d&apos;urgence — ajoutez au moins le propriétaire ou le gardien.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {contacts.map((c) => (
            <div key={c.id} className="glass flex items-center justify-between gap-3 rounded-2xl inner-glow border-white/[0.06] p-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{c.name}</p>
                <p className="text-[11px] text-white/45">
                  {CONTACT_TYPES.find((t) => t.value === c.type)?.label ?? c.type}
                </p>
                <a href={`tel:${c.phone}`} className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-300 hover:underline">
                  <Phone className="h-3 w-3" /> {c.phone}
                </a>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  onClick={() => {
                    setDraft({ id: c.id, name: c.name, phone: c.phone, type: c.type });
                    setEditing(true);
                  }}
                  className="rounded-lg p-1.5 text-white/40 hover:text-teal-300"
                  aria-label={`Modifier ${c.name}`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => void post({ action: 'delete-contact', id: c.id }, 'Contact supprimé')}
                  className="rounded-lg p-1.5 text-white/40 hover:text-rose-400"
                  aria-label={`Supprimer ${c.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════════ 3. DÉPANNAGE — FAQ express (pré-remplie, éditable) ═══════════════ */
function DepannageTab({ tips, post }: { tips: TroubTip[]; post: PostFn }) {
  const empty = { problem: '', steps: '', category: 'autre', id: undefined as string | undefined };
  const [draft, setDraft] = useState<typeof empty>(empty);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const save = async () => {
    if (!draft.problem.trim() || !draft.steps.trim()) {
      toast.error('Problème et manipulations requis');
      return;
    }
    setSaving(true);
    const ok = await post(
      {
        action: 'save-tip',
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          problem: draft.problem,
          steps: draft.steps,
          category: draft.category,
        },
      },
      'Fiche enregistrée ✅',
    );
    setSaving(false);
    if (ok) {
      setDraft(empty);
      setEditing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-white/45">
        Affichées sur le <b className="text-white/70">QR du salon</b> (onglet « Dépannage ») : 2-3
        manipulations rapides à essayer avant d&apos;appeler un technicien. Pré-remplie — adaptez
        librement.
      </p>

      <div className="glass rounded-2xl inner-glow p-4">
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-white/50">
          {editing ? '✏️ Modifier la fiche' : '➕ Nouvelle fiche dépannage'}
        </p>
        <div className="grid grid-cols-1 gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px]">
            <input
              className={inputCls}
              placeholder="Problème (ex: Plus d'image sur la TV ?)"
              value={draft.problem}
              onChange={(e) => setDraft({ ...draft, problem: e.target.value })}
            />
            <select
              className={inputCls}
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            >
              {TIP_CATS.map((c) => (
                <option key={c} value={c} className="bg-[#14111f]">
                  {TIP_CAT_EMOJI[c]} {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            className={`${inputCls} min-h-[90px]`}
            placeholder="Manipulations — une par ligne (2-3 suffisent)"
            value={draft.steps}
            onChange={(e) => setDraft({ ...draft, steps: e.target.value })}
          />
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {editing ? 'Enregistrer' : 'Ajouter'}
          </button>
          {editing && (
            <button
              onClick={() => {
                setDraft(empty);
                setEditing(false);
              }}
              className={btnGhost}
            >
              Annuler
            </button>
          )}
          <button
            onClick={() => void post({ action: 'reset-tips' }, 'FAQ réinitialisée aux fiches par défaut')}
            className={`${btnGhost} ml-auto`}
            title="Revenir aux fiches par défaut"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Réinitialiser
          </button>
        </div>
      </div>

      {tips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
          Aucune fiche — réinitialisez pour retrouver les fiches par défaut.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {tips.map((t) => (
            <div key={t.id} className="glass rounded-2xl inner-glow border-white/[0.06]">
              <button
                onClick={() => setOpenId(openId === t.id ? null : t.id)}
                className="flex w-full items-center justify-between gap-3 p-3.5 text-left"
                aria-expanded={openId === t.id}
              >
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">
                  {TIP_CAT_EMOJI[t.category] ?? '🔧'} {t.problem}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDraft({ id: t.id, problem: t.problem, steps: t.steps, category: t.category });
                      setEditing(true);
                      setOpenId(t.id);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && setDraft({ id: t.id, problem: t.problem, steps: t.steps, category: t.category })}
                    className="rounded-lg p-1.5 text-white/40 hover:text-teal-300"
                    aria-label={`Modifier ${t.problem}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      void post({ action: 'delete-tip', id: t.id }, 'Fiche supprimée');
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && post({ action: 'delete-tip', id: t.id })}
                    className="rounded-lg p-1.5 text-white/40 hover:text-rose-400"
                    aria-label={`Supprimer ${t.problem}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </span>
                  <ChevronDown className={`h-4 w-4 text-white/40 transition-transform ${openId === t.id ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {openId === t.id && (
                <ol className="border-t border-white/[0.06] px-3.5 py-3">
                  {t.steps.split('\n').filter(Boolean).map((step, i) => (
                    <li key={i} className="flex gap-2.5 py-1 text-sm text-white/70">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-500/15 text-[10px] font-bold text-teal-300">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════════ 4. CHECKLISTS — ménage/rangement par pièce ═══════════════ */
function TachesTab({ tasks, zones, post }: { tasks: RoomTaskItem[]; zones: ZoneLite[]; post: PostFn }) {
  const empty = {
    zoneId: '',
    zoneName: '',
    title: '',
    frequency: 'weekly',
    customDays: 7,
    id: undefined as string | undefined,
  };
  const [draft, setDraft] = useState<typeof empty>(empty);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const zoneList = zones.length > 0 ? zones : [];
  const save = async () => {
    const zoneName = draft.zoneId
      ? zoneList.find((z) => z.id === draft.zoneId)?.name ?? draft.zoneName
      : draft.zoneName.trim();
    if (!zoneName || !draft.title.trim()) {
      toast.error('Pièce et tâche requises');
      return;
    }
    setSaving(true);
    const ok = await post(
      {
        action: 'save-task',
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          zoneId: draft.zoneId || null,
          zoneName,
          title: draft.title,
          frequency: draft.frequency,
          customDays: draft.frequency === 'custom' ? Number(draft.customDays) || 7 : null,
        },
      },
      'Tâche enregistrée ✅',
    );
    setSaving(false);
    if (ok) {
      setDraft(empty);
      setEditing(false);
    }
  };

  // Grouper par pièce
  const byZone = new Map<string, RoomTaskItem[]>();
  for (const t of tasks) {
    const arr = byZone.get(t.zoneName) ?? [];
    arr.push(t);
    byZone.set(t.zoneName, arr);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-white/45">
        Chaque pièce a sa checklist sur <b className="text-white/70">son QR</b> (onglet « Ménage »)
        — quotidian, hebdo ou personnalisé, avec l&apos;historique « fait le … ». Les chambres, la
        cuisine, le salon : toutes les pièces peuvent en avoir.
      </p>

      <div className="glass rounded-2xl inner-glow p-4">
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-white/50">
          {editing ? '✏️ Modifier la tâche' : '➕ Nouvelle tâche'}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <select
            className={inputCls}
            value={draft.zoneId}
            onChange={(e) => {
              const zid = e.target.value;
              const zn = zoneList.find((z) => z.id === zid)?.name ?? '';
              setDraft({ ...draft, zoneId: zid, zoneName: zn });
            }}
          >
            <option value="" className="bg-[#14111f]">
              {zoneList.length > 0 ? '— Choisir une pièce existante —' : '— Saisir le nom ci-dessous —'}
            </option>
            {zoneList.map((z) => (
              <option key={z.id} value={z.id} className="bg-[#14111f]">
                {z.name}
              </option>
            ))}
          </select>
          <input
            className={inputCls}
            placeholder="Ou nom de la pièce (ex: Chambre Awa)"
            value={draft.zoneId ? '' : draft.zoneName}
            onChange={(e) => setDraft({ ...draft, zoneName: e.target.value, zoneId: '' })}
            disabled={!!draft.zoneId}
          />
          <input
            className={inputCls}
            placeholder="Tâche (ex: Changer les draps)"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <div className="flex gap-2">
            <select
              className={inputCls}
              value={draft.frequency}
              onChange={(e) => setDraft({ ...draft, frequency: e.target.value })}
            >
              {FREQUENCIES.map((f) => (
                <option key={f.value} value={f.value} className="bg-[#14111f]">
                  {f.label}
                </option>
              ))}
            </select>
            {draft.frequency === 'custom' && (
              <input
                className={`${inputCls} w-24 shrink-0`}
                type="number"
                min={1}
                max={365}
                value={draft.customDays}
                onChange={(e) => setDraft({ ...draft, customDays: Number(e.target.value) })}
                aria-label="Intervalle en jours"
              />
            )}
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {editing ? 'Enregistrer' : 'Ajouter'}
          </button>
          {editing && (
            <button
              onClick={() => {
                setDraft(empty);
                setEditing(false);
              }}
              className={btnGhost}
            >
              Annuler
            </button>
          )}
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
          Aucune tâche — commencez par « Changer les draps » hebdo dans la chambre.
        </div>
      ) : (
        [...byZone.entries()].map(([zoneName, list]) => (
          <div key={zoneName}>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/45">🧹 {zoneName}</p>
            <div className="flex flex-col gap-2">
              {list.map((t) => (
                <div
                  key={t.id}
                  className="glass flex items-center justify-between gap-3 rounded-2xl inner-glow border-white/[0.06] p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{t.title}</p>
                    <p className="text-[11px] text-white/45">
                      {FREQUENCIES.find((f) => f.value === t.frequency)?.label ?? t.frequency}
                      {t.frequency === 'custom' && t.customDays ? ` (tous les ${t.customDays} j)` : ''}
                      {t.lastDoneAt ? ` · fait le ${fmtDate(t.lastDoneAt)}` : ' · jamais fait'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => void post({ action: 'done-task', id: t.id }, 'Noté « fait » ✅')}
                      className="flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                      title="Marquer comme fait maintenant"
                    >
                      <Check className="h-3.5 w-3.5" /> Fait
                    </button>
                    <button
                      onClick={() => {
                        setDraft({
                          id: t.id,
                          zoneId: t.zoneId ?? '',
                          zoneName: t.zoneName,
                          title: t.title,
                          frequency: t.frequency,
                          customDays: t.customDays ?? 7,
                        });
                        setEditing(true);
                      }}
                      className="rounded-lg p-1.5 text-white/40 hover:text-teal-300"
                      aria-label={`Modifier ${t.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => void post({ action: 'delete-task', id: t.id }, 'Tâche supprimée')}
                      className="rounded-lg p-1.5 text-white/40 hover:text-rose-400"
                      aria-label={`Supprimer ${t.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* ═══════════════ 5. FAVORIS — boutons rapides du QR cuisine ═══════════════ */
function FavorisTab({ favorites, post }: { favorites: ShoppingFav[]; post: PostFn }) {
  const empty = { name: '', unit: 'pièce', category: 'alimentaire', id: undefined as string | undefined };
  const [draft, setDraft] = useState<typeof empty>(empty);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!draft.name.trim()) {
      toast.error('Nom requis');
      return;
    }
    setSaving(true);
    const ok = await post(
      {
        action: 'save-favorite',
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          name: draft.name,
          unit: draft.unit,
          category: draft.category,
        },
      },
      'Favori enregistré ✅',
    );
    setSaving(false);
    if (ok) setDraft(empty);
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-white/45">
        Affichés comme <b className="text-white/70">boutons rapides sur le QR cuisine</b> — un tap
        sur « Gaz » et l&apos;article arrive dans la liste de courses. Pré-remplis, personnalisez
        librement.
      </p>

      <div className="glass rounded-2xl inner-glow p-4">
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-white/50">
          {draft.id ? '✏️ Modifier le favori' : '➕ Nouveau favori'}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            className={inputCls}
            placeholder="Article (ex: Huile)"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <select
            className={inputCls}
            value={draft.unit}
            onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
          >
            {UNITS.map((u) => (
              <option key={u} value={u} className="bg-[#14111f]">
                {u}
              </option>
            ))}
          </select>
          <select
            className={inputCls}
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          >
            {['alimentaire', 'boissons', 'hygiène', 'entretien', 'autre'].map((c) => (
              <option key={c} value={c} className="bg-[#14111f]">
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {draft.id ? 'Enregistrer' : 'Ajouter'}
          </button>
          <button
            onClick={() => void post({ action: 'reset-favorites' }, 'Favoris réinitialisés')}
            className={`${btnGhost} ml-auto`}
            title="Revenir aux favoris par défaut (huile, sel, épices, eau, gaz…)"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Réinitialiser
          </button>
        </div>
      </div>

      {favorites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
          Aucun favori — réinitialisez pour retrouver les boutons par défaut.
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {favorites.map((f) => (
            <span
              key={f.id}
              className="group flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] py-1.5 pl-3 pr-1.5 text-xs font-semibold text-white/80"
            >
              {f.name}
              <span className="text-[10px] font-normal text-white/35">{f.unit}</span>
              <button
                onClick={() => {
                  setDraft({ id: f.id, name: f.name, unit: f.unit, category: f.category });
                }}
                className="rounded-full p-1 text-white/30 hover:text-teal-300"
                aria-label={`Modifier ${f.name}`}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                onClick={() => void post({ action: 'delete-favorite', id: f.id }, 'Favori supprimé')}
                className="rounded-full p-1 text-white/30 hover:text-rose-400"
                aria-label={`Supprimer ${f.name}`}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
