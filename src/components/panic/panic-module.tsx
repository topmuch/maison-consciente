'use client';

/* ═══════════════════════════════════════════════════════════════
   MODULE PANIQUE — Dashboard (demande du foyer)

   Le maillon manquant entre le bouton panique des QR (Entrée &
   Chambre) et la famille :
   • 🚨 Alerte en direct quand quelqu'un déclenche le bouton panique
     (email SOS immédiat déjà envoyé par /api/portal-events) —
     bannière rouge + boutons WhatsApp pré-remplis vers chaque contact
   • 💬 Message pré-rempli personnalisable (« Je suis en urgence —
     venez chez moi ou appelez la police. ») utilisé par le bouton
     panique des portails (1ʳᵉ ligne du WhatsApp, GPS + heure ajoutés)
   • 👥 Contacts d'urgence WhatsApp — mêmes données que Vie pratique →
     Urgence (EmergencyContact), source unique de vérité
   • 🕘 Historique des alertes panique du foyer
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Check,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Siren,
  Trash2,
  X,
} from 'lucide-react';

interface PanicEvent {
  id: string;
  title: string;
  lines: string[];
  memberName: string | null;
  createdAt: string;
}

interface PanicContact {
  id: string;
  name: string;
  phone: string;
  type: string;
}

interface PanicData {
  householdName: string | null;
  panicMessage: string | null;
  contacts: PanicContact[];
  events: PanicEvent[];
}

const TYPE_LABELS: Record<string, string> = {
  emergency: 'Urgence',
  family: 'Famille',
  service: 'Service',
};

const DEFAULT_MESSAGE = 'Je suis en urgence — venez chez moi ou appelez la police.';

/* Alerte considérée « en cours » pendant 2 h après le déclenchement */
const ALERT_WINDOW_MS = 2 * 60 * 60 * 1000;

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const inputCls =
  'h-10 w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 text-sm text-[#e2e8f0] placeholder:text-[#475569] focus:border-teal-400/40 focus:outline-none';

export function PanicModule() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PanicData | null>(null);

  /* ── Message pré-rempli ── */
  const [msgDraft, setMsgDraft] = useState('');
  const [msgSaving, setMsgSaving] = useState(false);

  /* ── Contacts : formulaire d'ajout / édition ── */
  const [contactForm, setContactForm] = useState<{ id?: string; name: string; phone: string; type: string } | null>(null);
  const [contactSaving, setContactSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/panic');
      const json = await res.json().catch(() => null);
      if (json?.success) {
        setData({
          householdName: json.householdName ?? null,
          panicMessage: json.panicMessage ?? null,
          contacts: (json.contacts ?? []) as PanicContact[],
          events: (json.events ?? []) as PanicEvent[],
        });
        setMsgDraft(json.panicMessage ?? '');
      } else {
        toast.error(json?.error ?? 'Chargement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* ── Enregistrer le message pré-rempli ── */
  const saveMessage = async () => {
    setMsgSaving(true);
    try {
      const res = await fetch('/api/panic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ panicMessage: msgDraft.trim() || null }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error ?? 'Enregistrement impossible');
        return;
      }
      toast.success('Message d\u2019urgence enregistré — actif sur les QR entrée & chambre');
      await load();
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setMsgSaving(false);
    }
  };

  /* ── Contacts : création / édition / suppression (source Vie pratique) ── */
  const saveContact = async () => {
    if (!contactForm) return;
    if (!contactForm.name.trim() || !contactForm.phone.trim()) {
      toast.error('Nom et téléphone requis');
      return;
    }
    setContactSaving(true);
    try {
      const res = await fetch('/api/life-hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-contact',
          data: {
            ...(contactForm.id ? { id: contactForm.id } : {}),
            name: contactForm.name.trim(),
            phone: contactForm.phone.trim(),
            type: contactForm.type,
          },
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error ?? 'Enregistrement impossible');
        return;
      }
      toast.success(contactForm.id ? 'Contact mis à jour' : 'Contact ajouté — il sera alerté par le bouton panique');
      setContactForm(null);
      await load();
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setContactSaving(false);
    }
  };

  const deleteContact = async (id: string, name: string) => {
    if (!window.confirm(`Supprimer « ${name} » des contacts d'urgence ?`)) return;
    try {
      const res = await fetch('/api/life-hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-contact', id }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error ?? 'Suppression impossible');
        return;
      }
      toast.success('Contact supprimé');
      await load();
    } catch {
      toast.error('Erreur réseau');
    }
  };

  /* ── Alerte en cours ? ── */
  const activeAlert =
    data && data.events.length > 0 && Date.now() - new Date(data.events[0].createdAt).getTime() < ALERT_WINDOW_MS
      ? data.events[0]
      : null;

  /* Message WhatsApp de la famille vers un contact (depuis le dashboard) */
  const alertWaLink = (phone: string) => {
    const who = activeAlert?.memberName
      ? `${activeAlert.memberName} a déclenché le bouton panique`
      : 'Le bouton panique a été déclenché';
    const text = [
      `🚨 Alerte panique — ${data?.householdName ?? 'la maison'}`,
      `${who} à ${new Date(activeAlert?.createdAt ?? Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`,
      "Merci d'appeler la famille ou de vous rendre sur place.",
    ].join('\n');
    return `https://wa.me/${phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 min-[1400px]:p-6">
      {/* ─── Header ─── */}
      <div>
        <h1 className="flex items-center gap-2.5 font-serif text-2xl font-bold text-[#e2e8f0]">
          <Siren className="h-6 w-6 text-rose-400" />
          Panique
        </h1>
        <p className="mt-1 text-sm text-[#64748b]">
          Le bouton panique des QR <span className="font-semibold text-white/70">Entrée</span> et{' '}
          <span className="font-semibold text-white/70">Chambre</span> prévient la famille ici et par
          email immédiat — et prépare un message WhatsApp pré-rempli (position GPS jointe) vers vos
          contacts de confiance.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
        </div>
      ) : (
        <>
          {/* ═══ Alerte panique en cours (dernier déclenchement < 2 h) ═══ */}
          {activeAlert ? (
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-3xl border border-rose-500/40 bg-rose-500/[0.10] p-5 shadow-[0_0_36px_rgba(244,63,94,0.18)]"
              role="alert"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/20">
                  <Siren className="h-6 w-6 animate-pulse text-rose-400" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-rose-300">Alerte panique en cours</p>
                  <p className="mt-0.5 text-xs text-white/70">{activeAlert.title}</p>
                  <p className="mt-0.5 text-[11px] text-white/45">{fmtDateTime(activeAlert.createdAt)}</p>
                  {activeAlert.lines.length > 0 && (
                    <ul className="mt-2 space-y-0.5">
                      {activeAlert.lines.slice(0, 3).map((l, i) => (
                        <li key={i} className="text-[11px] leading-relaxed text-white/55">
                          · {l}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              {/* Prévenir les contacts en un tap (WhatsApp pré-rempli) */}
              {data && data.contacts.length > 0 && (
                <div className="mt-4 border-t border-rose-400/20 pt-3">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-rose-300/80">
                    Prévenir les contacts de confiance (WhatsApp)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {data.contacts.map((c) => (
                      <div key={c.id} className="flex items-center gap-1.5">
                        <a
                          href={alertWaLink(c.phone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 text-xs font-black text-white shadow-lg transition-transform hover:scale-[1.03]"
                        >
                          <MessageCircle className="h-4 w-4" />
                          {c.name}
                        </a>
                        <a
                          href={`tel:${c.phone.replace(/\s+/g, '')}`}
                          aria-label={`Appeler ${c.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/70 transition-colors hover:text-white"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.section>
          ) : (
            <div className="flex items-center gap-3 rounded-3xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
              <Check className="h-5 w-5 shrink-0 text-emerald-400" />
              <p className="text-xs leading-relaxed text-white/65">
                Aucune alerte panique en cours. Les déclenchements du bouton panique apparaîtront ici
                en rouge et préviendront la famille par email immédiat.
              </p>
            </div>
          )}

          {/* ═══ Message pré-rempli ═══ */}
          <section className="rounded-3xl border border-white/[0.07] bg-white/[0.03] p-5">
            <p className="text-sm font-semibold text-[#e2e8f0]">Message d&apos;urgence pré-rempli</p>
            <p className="mt-1 text-xs leading-relaxed text-[#64748b]">
              1ʳᵉ ligne du message WhatsApp envoyé quand quelqu&apos;un appuie sur le bouton panique
              (QR entrée ou chambre). La pièce, l&apos;identité, la position GPS et l&apos;heure sont
              ajoutées automatiquement après ce texte.
            </p>
            <textarea
              value={msgDraft}
              onChange={(e) => setMsgDraft(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder={DEFAULT_MESSAGE}
              aria-label="Message d'urgence pré-rempli"
              className="mt-3 w-full resize-none rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 text-sm leading-relaxed text-[#e2e8f0] placeholder:text-[#475569] focus:border-teal-400/40 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-[#475569]">
                {msgDraft.trim() ? `« ${msgDraft.trim()} »` : `Défaut : « ${DEFAULT_MESSAGE} »`} ·{' '}
                {msgDraft.length}/300
              </p>
              <button
                onClick={saveMessage}
                disabled={msgSaving}
                className="flex h-10 items-center gap-2 rounded-xl bg-teal-500/20 px-4 text-xs font-bold text-teal-300 transition-colors hover:bg-teal-500/30 disabled:opacity-50"
              >
                {msgSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Enregistrer
              </button>
            </div>
          </section>

          {/* ═══ Contacts d'urgence WhatsApp ═══ */}
          <section className="rounded-3xl border border-white/[0.07] bg-white/[0.03] p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#e2e8f0]">Contacts d&apos;urgence (WhatsApp)</p>
                <p className="mt-0.5 text-xs text-[#64748b]">
                  Alerte par le bouton panique · mêmes contacts que Vie pratique → Urgence
                </p>
              </div>
              <button
                onClick={() => setContactForm({ name: '', phone: '', type: 'emergency' })}
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-teal-500/20 px-3.5 text-xs font-bold text-teal-300 transition-colors hover:bg-teal-500/30"
              >
                <Plus className="h-4 w-4" />
                Ajouter
              </button>
            </div>

            {/* Formulaire d'ajout / édition */}
            {contactForm && (
              <div className="mt-4 rounded-2xl border border-teal-400/25 bg-teal-500/[0.05] p-4">
                <p className="mb-3 text-xs font-bold text-teal-300">
                  {contactForm.id ? 'Modifier le contact' : 'Nouveau contact de confiance'}
                </p>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <input
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    placeholder="Nom (ex : Oncle Marc)"
                    className={inputCls}
                    aria-label="Nom du contact"
                  />
                  <input
                    value={contactForm.phone}
                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                    placeholder="WhatsApp (ex : +221771234567)"
                    className={inputCls}
                    inputMode="tel"
                    aria-label="Numéro WhatsApp du contact"
                  />
                  <select
                    value={contactForm.type}
                    onChange={(e) => setContactForm({ ...contactForm, type: e.target.value })}
                    className={inputCls}
                    aria-label="Type de contact"
                  >
                    <option value="emergency">Urgence (principal)</option>
                    <option value="family">Famille</option>
                    <option value="service">Service (gardien…)</option>
                  </select>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    onClick={() => setContactForm(null)}
                    className="flex h-10 items-center gap-1.5 rounded-xl border border-white/10 px-3.5 text-xs font-semibold text-white/60 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                    Annuler
                  </button>
                  <button
                    onClick={saveContact}
                    disabled={contactSaving}
                    className="flex h-10 items-center gap-1.5 rounded-xl bg-teal-500/25 px-4 text-xs font-bold text-teal-300 hover:bg-teal-500/35 disabled:opacity-50"
                  >
                    {contactSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    Enregistrer
                  </button>
                </div>
              </div>
            )}

            {/* Liste des contacts */}
            {data && data.contacts.length === 0 && !contactForm ? (
              <p className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] p-4 text-xs leading-relaxed text-amber-200/80">
                <span className="font-bold">Aucun contact de confiance.</span> Le bouton panique des QR
                a besoin d&apos;au moins un contact WhatsApp — ajoutez le propriétaire, un proche ou le
                gardien pour que l&apos;alerte puisse partir.
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {data?.contacts.map((c, i) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.07] bg-black/20 px-3.5 py-3"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-xs font-black text-teal-300">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-bold text-[#e2e8f0]">
                        {c.name}
                        {i === 0 && c.type === 'emergency' && (
                          <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-black text-rose-300">
                            PRINCIPAL
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#64748b]">
                        {c.phone} · {TYPE_LABELS[c.type] ?? c.type}
                      </p>
                    </div>
                    <a
                      href={`https://wa.me/${c.phone.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-9 items-center gap-1.5 rounded-full bg-[#25D366]/90 px-3 text-[11px] font-black text-white"
                      title={`Tester le WhatsApp de ${c.name}`}
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                    <button
                      onClick={() =>
                        setContactForm({ id: c.id, name: c.name, phone: c.phone, type: c.type })
                      }
                      className="rounded-lg p-2 text-white/40 hover:bg-white/5 hover:text-white"
                      aria-label={`Modifier ${c.name}`}
                      title="Modifier"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => deleteContact(c.id, c.name)}
                      className="rounded-lg p-2 text-white/40 hover:bg-rose-500/10 hover:text-rose-400"
                      aria-label={`Supprimer ${c.name}`}
                      title="Supprimer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ═══ Historique des alertes ═══ */}
          <section className="rounded-3xl border border-white/[0.07] bg-white/[0.03] p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#e2e8f0]">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Historique des alertes panique
            </p>
            {data && data.events.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-[#64748b]">
                Aucune alerte pour l&apos;instant — c&apos;est une bonne nouvelle. Les déclenchements
                du bouton panique (QR entrée &amp; chambre) s&apos;afficheront ici.
              </p>
            ) : (
              <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                {data?.events.map((e) => (
                  <div
                    key={e.id}
                    className="rounded-2xl border border-white/[0.06] bg-black/20 px-3.5 py-3"
                  >
                    <p className="text-xs font-bold text-[#e2e8f0]">{e.title}</p>
                    {e.lines.length > 0 && (
                      <ul className="mt-1 space-y-0.5">
                        {e.lines.slice(0, 4).map((l, i) => (
                          <li key={i} className="text-[11px] leading-relaxed text-[#64748b]">
                            · {l}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-1.5 text-[10px] font-medium text-[#475569]">{fmtDateTime(e.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
