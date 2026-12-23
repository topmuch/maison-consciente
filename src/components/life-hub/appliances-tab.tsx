'use client';

/* ═══════════════════════════════════════════════════════════════
   APPLIANCES TAB — Vie pratique → onglet « Garanties »

   Le foyer enregistre ses appareils : nom, marque, date d'achat,
   numéro de série, contact SAV direct et fin de garantie. Les
   fiches sortent automatiquement sur le QR salon (Dépannage →
   Appareils & garanties) avec badge d'alerte fin de garantie.
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { Loader2, Pencil, Plus, ShieldAlert, ShieldCheck, ShieldX, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export interface ApplianceRow {
  id: string;
  name: string;
  brand: string | null;
  purchaseDate: string | null;
  serialNumber: string | null;
  savName: string | null;
  savPhone: string | null;
  warrantyEnd: string | null;
  notes: string | null;
}

type PostFn = (payload: Record<string, unknown>, successMsg?: string) => Promise<boolean>;

const inputCls =
  'w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-teal-400/40';
const btnPrimary =
  'flex h-10 items-center justify-center gap-1.5 rounded-xl bg-teal-500/20 px-4 text-xs font-bold text-teal-300 transition-colors hover:bg-teal-500/30 disabled:opacity-40';
const btnGhost =
  'flex h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-white/60 transition-colors hover:text-white';

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function warrantyBadge(warrantyEnd: string | null): { cls: string; label: string } {
  if (!warrantyEnd) return { cls: 'border-white/15 bg-white/[0.06] text-white/50', label: 'Non renseignée' };
  const end = new Date(warrantyEnd);
  if (isNaN(end.getTime())) return { cls: 'border-white/15 bg-white/[0.06] text-white/50', label: 'Non renseignée' };
  const days = Math.ceil((end.getTime() - Date.now()) / 86400000);
  if (days < 0) return { cls: 'border-red-400/50 bg-red-500/15 text-red-300', label: 'Garantie expirée' };
  if (days <= 30) return { cls: 'border-amber-400/50 bg-amber-500/15 text-amber-300', label: `Expire dans ${days} j` };
  return { cls: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300', label: `Jusqu'au ${fmtDate(warrantyEnd)}` };
}

const emptyDraft = {
  id: undefined as string | undefined,
  name: '',
  brand: '',
  purchaseDate: '',
  serialNumber: '',
  savName: '',
  savPhone: '',
  warrantyEnd: '',
  notes: '',
};

export function AppliancesTab({ appliances, post }: { appliances: ApplianceRow[]; post: PostFn }) {
  const [draft, setDraft] = useState<typeof emptyDraft>(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const openCreate = () => {
    setDraft(emptyDraft);
    setEditing(true);
  };

  const openEdit = (a: ApplianceRow) => {
    setDraft({
      id: a.id,
      name: a.name,
      brand: a.brand ?? '',
      purchaseDate: a.purchaseDate ? a.purchaseDate.slice(0, 10) : '',
      serialNumber: a.serialNumber ?? '',
      savName: a.savName ?? '',
      savPhone: a.savPhone ?? '',
      warrantyEnd: a.warrantyEnd ? a.warrantyEnd.slice(0, 10) : '',
      notes: a.notes ?? '',
    });
    setEditing(true);
  };

  const save = async () => {
    if (!draft.name.trim()) {
      toast.error('Le nom de l\u2019appareil est requis');
      return;
    }
    setSaving(true);
    const ok = await post(
      {
        action: 'save-appliance',
        data: {
          id: draft.id,
          name: draft.name.trim(),
          brand: draft.brand.trim() || null,
          purchaseDate: draft.purchaseDate || null,
          serialNumber: draft.serialNumber.trim() || null,
          savName: draft.savName.trim() || null,
          savPhone: draft.savPhone.trim() || null,
          warrantyEnd: draft.warrantyEnd || null,
          notes: draft.notes.trim() || null,
        },
      },
      draft.id ? 'Appareil mis à jour' : 'Appareil enregistré — visible sur le QR Salon',
    );
    setSaving(false);
    if (ok) {
      setDraft(emptyDraft);
      setEditing(false);
    }
  };

  const remove = async (id: string) => {
    await post({ action: 'delete-appliance', id }, 'Appareil supprimé');
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-white/50">
        Appareils du foyer avec date d&apos;achat, numéro de série, contact SAV et fin de garantie.
        Badge d&apos;alerte automatique sur le QR salon (orange &lt; 30 jours, rouge expirée).
      </p>

      {/* ── Formulaire ── */}
      {editing ? (
        <div className="space-y-2.5 rounded-2xl border border-teal-400/20 bg-black/20 p-4">
          <div className="grid gap-2.5 min-[560px]:grid-cols-2">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Appareil (ex: TV Salon, Réfrigérateur)"
              className={inputCls}
            />
            <input
              value={draft.brand}
              onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
              placeholder="Marque (ex: Samsung)"
              className={inputCls}
            />
            <label className="text-[11px] text-white/50">
              Date d&apos;achat
              <input
                type="date"
                value={draft.purchaseDate}
                onChange={(e) => setDraft({ ...draft, purchaseDate: e.target.value })}
                className={`${inputCls} mt-1`}
              />
            </label>
            <label className="text-[11px] text-white/50">
              Fin de garantie (alerte automatique)
              <input
                type="date"
                value={draft.warrantyEnd}
                onChange={(e) => setDraft({ ...draft, warrantyEnd: e.target.value })}
                className={`${inputCls} mt-1`}
              />
            </label>
            <input
              value={draft.serialNumber}
              onChange={(e) => setDraft({ ...draft, serialNumber: e.target.value })}
              placeholder="Numéro de série"
              className={inputCls}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={draft.savName}
                onChange={(e) => setDraft({ ...draft, savName: e.target.value })}
                placeholder="Contact SAV (nom)"
                className={inputCls}
              />
              <input
                value={draft.savPhone}
                onChange={(e) => setDraft({ ...draft, savPhone: e.target.value })}
                placeholder="Téléphone SAV"
                inputMode="tel"
                className={inputCls}
              />
            </div>
          </div>
          <textarea
            value={draft.notes}
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            placeholder="Notes (ex: extension de garantie, facture dans le tiroir…)"
            rows={2}
            className={inputCls}
          />
          <div className="flex gap-2">
            <button onClick={save} disabled={saving} className={btnPrimary}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {draft.id ? 'Mettre à jour' : 'Enregistrer l\u2019appareil'}
            </button>
            <button
              onClick={() => {
                setEditing(false);
                setDraft(emptyDraft);
              }}
              className={btnGhost}
            >
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <button onClick={openCreate} className={btnPrimary + ' self-start'}>
          <Plus className="h-3.5 w-3.5" /> Ajouter un appareil
        </button>
      )}

      {/* ── Liste ── */}
      {appliances.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/40">
          Aucun appareil — ajoutez la TV, le frigo, la clim…
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {appliances.map((a) => {
            const badge = warrantyBadge(a.warrantyEnd);
            const Icon =
              badge.label.startsWith('Expire') ? ShieldAlert : badge.label === 'Garantie expirée' ? ShieldX : ShieldCheck;
            return (
              <div key={a.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-white">
                        {a.name}
                        {a.brand ? <span className="font-medium text-white/50"> · {a.brand}</span> : null}
                      </p>
                      <span
                        className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badge.cls}`}
                      >
                        <Icon className="h-3 w-3" />
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-white/50">
                      {a.purchaseDate ? `Acheté le ${fmtDate(a.purchaseDate)}` : 'Date d\u2019achat inconnue'}
                      {a.serialNumber ? ` · S/N ${a.serialNumber}` : ''}
                      {a.savName || a.savPhone ? ` · SAV : ${a.savName ?? ''} ${a.savPhone ?? ''}` : ''}
                    </p>
                    {a.notes ? <p className="mt-1 text-[11px] italic text-white/40">{a.notes}</p> : null}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => openEdit(a)}
                      aria-label={`Modifier ${a.name}`}
                      className="rounded-lg p-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => remove(a.id)}
                      aria-label={`Supprimer ${a.name}`}
                      className="rounded-lg p-2 text-red-400/80 transition-colors hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
