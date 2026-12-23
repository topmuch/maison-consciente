'use client';

/* ═══════════════════════════════════════════════════════════════
   PAGE PUBLIQUE — QR FEMME DE MÉNAGE (/menage/[slug])

   Scanné par l'aide ménagère, ce portail 100 % mobile lui donne :
   1. Pointage rapide — gros bouton « Arrivée / Départ » horodaté
   2. Consigne du jour / priorités — bandeau ambre en haut + audio
   3. Checklist par zone — grosses cases à cocher (Entrée/Salon,
      Chambre, Salle de bain, Cuisine) + progression
   4. Produits, matériel & sécurité — emplacements, fiches produits,
      code couleur des chiffons
   5. Stocks 1 clic — « Plus de lessive » → alerte WhatsApp pré-remplie
      + ajout automatique à la liste de courses
   6. Anomalie & preuve visuelle — photo + note ; « Ménage terminé »
      avec 1-2 photos des pièces principales
   7. Contact & départ — WhatsApp / appel en 1 clic + checklist finale
   ═══════════════════════════════════════════════════════════════ */

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DoorOpen,
  LogOut,
  Sparkles,
  ClipboardList,
  ListChecks,
  ShieldAlert,
  PackageX,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Camera,
  Phone,
  MessageCircle,
  Volume2,
  Loader2,
  X,
  Plus,
  ChevronDown,
  ChevronRight,
  HeartHandshake,
  Brush,
} from 'lucide-react';

/* ── Types ── */
interface HousekeeperPortalConfig {
  housekeeperName: string | null;
  dailyNotes: string[];
  checklist: Record<string, string[]>;
  supplies: {
    equipment?: string;
    productSheets?: Array<{ icon?: string; title?: string; text?: string }>;
    colorCodes?: Array<{ color?: string; usage?: string }>;
  };
  stockItems: string[];
  whatsappAlerts: boolean;
  departure: string[];
  contactName: string | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
}

interface TodayState {
  arrivalAt: string | null;
  departureAt: string | null;
  tasks: Record<string, boolean>;
  departureTasks: Record<string, boolean>;
  supplies: Array<{ item: string; at: string }>;
  issues: Array<{ note: string; photos: string[]; at: string }>;
  zonePhotos: Array<{ zone: string; phase: 'avant' | 'apres'; photos: string[]; at: string }>;
  doneAt: string | null;
  donePhotos: string[];
}

/* ── Staff maison (badge QR personnel) ── */
interface PortalStaff {
  id: string;
  name: string;
  role: string;
}

interface PortalStaffItem extends PortalStaff {
  badgeToken: string;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

const ZONE_LABELS: Record<string, { label: string; emoji: string }> = {
  "entrée_salon": { label: 'Entrée / Salon', emoji: '🛋️' },
  chambre: { label: 'Chambre', emoji: '🛏️' },
  salle_de_bain: { label: 'Salle de bain', emoji: '🚿' },
  cuisine: { label: 'Cuisine', emoji: '🍳' },
};

/* Rôles du staff maison (écran « Qui êtes-vous ? ») */
const STAFF_ROLE_LABELS: Record<string, string> = {
  menage: 'Ménage',
  cuisine: 'Cuisine',
  jardin: 'Jardin',
  gardien: 'Gardien',
  autre: 'Autre',
};

/* Pastilles colorées des cartes d'identification (violet / teal / ambre…) */
const STAFF_PICKER_COLORS = ['#a78bfa', '#22e3c0', '#fbbf24', '#fb7185', '#34d399', '#fb923c'];

function zoneMeta(key: string) {
  return ZONE_LABELS[key] || { label: key, emoji: '🏠' };
}

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/* ── Compression photo (canvas → JPEG ~900px) ── */
async function compressPhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read-error'));
    reader.readAsDataURL(file);
  });
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const max = 900;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/* ═══════════════════════════════════════════════════════
   PAGE
   ═══════════════════════════════════════════════════════ */
export default function MenagePortalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);

  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [householdName, setHouseholdName] = useState('');
  const [config, setConfig] = useState<HousekeeperPortalConfig | null>(null);
  const [today, setToday] = useState<TodayState | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [openZone, setOpenZone] = useState<string | null>('entrée_salon');

  /* ── Signalement anomalie ── */
  const [issueNote, setIssueNote] = useState('');
  const [issuePhotos, setIssuePhotos] = useState<string[]>([]);
  const issueInputRef = useRef<HTMLInputElement>(null);

  /* ── Ménage terminé ── */
  const [donePhotos, setDonePhotos] = useState<string[]>([]);
  const doneInputRef = useRef<HTMLInputElement>(null);
  const [showDoneModal, setShowDoneModal] = useState(false);

  /* ── Staff maison identifié (badge QR) ── */
  const [staff, setStaff] = useState<PortalStaff | null>(null);
  const [staffRequired, setStaffRequired] = useState(false);
  const [staffList, setStaffList] = useState<PortalStaffItem[]>([]);
  const [showStaffPicker, setShowStaffPicker] = useState(false);
  const [identifying, setIdentifying] = useState<string | null>(null);
  const staffTokenRef = useRef<string | null>(null);

  /* ── Photos avant / après par zone ── */
  const zonePhotoInputRef = useRef<HTMLInputElement>(null);
  const photoTargetRef = useRef<{ zone: string; phase: 'photo_before' | 'photo_after' } | null>(null);
  const [zonePhotoBusy, setZonePhotoBusy] = useState<string | null>(null);

  /* ── Toast auto-hide ── */
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const notify = useCallback((msg: string, ok = true) => setToast({ msg, ok }), []);

  /* ── Chargement initial (+ badge staff scanné dans l'URL ou mémorisé) ── */
  const loadPortal = useCallback(
    async (forcedToken?: string): Promise<void> => {
      const lsKey = `maellis_hk_staff_${slug}`;
      const urlToken = new URLSearchParams(window.location.search).get('staff');
      const stored = localStorage.getItem(lsKey);
      // Priorité : badge scanné dans l'URL > badge mémorisé (localStorage)
      const token = forcedToken || urlToken || stored;
      if (urlToken) localStorage.setItem(lsKey, urlToken);
      const qs = new URLSearchParams({ slug });
      if (token) qs.set('staff', token);
      try {
        const res = await fetch(`/api/housekeeper/portal?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) {
          setState({ status: 'error', message: data.error || 'QR introuvable' });
          return;
        }
        setHouseholdName(data.householdName || '');
        setConfig(data.config as HousekeeperPortalConfig);
        setToday(data.today as TodayState);
        const apiStaff = (data.staff || null) as PortalStaff | null;
        setStaff(apiStaff);
        if (apiStaff) {
          // Badge valide : identification confirmée et mémorisée
          if (token) {
            localStorage.setItem(lsKey, token);
            staffTokenRef.current = token;
          }
          setStaffRequired(false);
          setShowStaffPicker(false);
        } else {
          // Token périmé / révoqué : purge locale puis écran de choix si besoin
          if (stored) localStorage.removeItem(lsKey);
          staffTokenRef.current = null;
          const required = !!data.staffRequired;
          setStaffRequired(required);
          setStaffList((data.staffList || []) as PortalStaffItem[]);
          setShowStaffPicker(required);
        }
        setState({ status: 'ready' });
      } catch {
        setState({ status: 'error', message: 'Erreur de connexion' });
      }
    },
    [slug],
  );

  useEffect(() => {
    const run = async () => {
      await loadPortal();
    };
    void run();
  }, [loadPortal]);

  /* ── Appel d'action générique (le badge staff est joint à chaque action) ── */
  const postAction = useCallback(
    async (action: string, payload: Record<string, unknown> = {}): Promise<Record<string, unknown> | null> => {
      try {
        const res = await fetch('/api/housekeeper/portal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug,
            action,
            staffToken: staffTokenRef.current || undefined,
            ...payload,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          notify(data.error || 'Erreur', false);
          return null;
        }
        return data;
      } catch {
        notify('Erreur réseau', false);
        return null;
      }
    },
    [slug, notify],
  );

  /* ── Identification staff (écran « Qui êtes-vous ? ») ── */
  const identifyStaff = async (item: PortalStaffItem) => {
    if (identifying) return;
    setIdentifying(item.id);
    try {
      const res = await fetch('/api/housekeeper/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, action: 'identify_staff', staffToken: item.badgeToken }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.staff) {
        localStorage.setItem(`maellis_hk_staff_${slug}`, item.badgeToken);
        staffTokenRef.current = item.badgeToken;
        setStaff(data.staff as PortalStaff);
        setShowStaffPicker(false);
        await loadPortal(item.badgeToken);
        notify(`Bienvenue ${data.staff.name} — vous êtes identifié(e)`);
      } else {
        notify(data.error || 'Badge invalide', false);
      }
    } catch {
      notify('Erreur réseau', false);
    }
    setIdentifying(null);
  };

  /* ── Photos AVANT / APRÈS par zone ── */
  const openZonePhoto = (zone: string, phase: 'photo_before' | 'photo_after') => {
    photoTargetRef.current = { zone, phase };
    zonePhotoInputRef.current?.click();
  };

  const handleZonePhotoFile = async (files: FileList | null) => {
    const target = photoTargetRef.current;
    if (!files?.length || !target) return;
    const photo = await compressPhoto(files[0]);
    setZonePhotoBusy(`${target.zone}:${target.phase}`);
    const r = await postAction(target.phase, { zone: target.zone, photos: [photo] });
    if (r && today) {
      setToday({
        ...today,
        zonePhotos: [
          ...today.zonePhotos,
          {
            zone: target.zone,
            phase: target.phase === 'photo_before' ? 'avant' : 'apres',
            photos: [photo],
            at: new Date().toISOString(),
          },
        ],
      });
      notify(
        target.phase === 'photo_before'
          ? 'Photo AVANT enregistrée — la famille la verra dans le journal'
          : 'Photo APRÈS enregistrée — la famille la verra dans le journal',
      );
    }
    setZonePhotoBusy(null);
    photoTargetRef.current = null;
  };

  /* ── Pointage ── */
  const handleArrival = async () => {
    setBusy('arrival');
    const r = await postAction('arrival');
    if (r) {
      setToday((p) => (p ? { ...p, arrivalAt: String(r.at) } : p));
      notify('Arrivée enregistrée — bonne journée ! ✨');
    }
    setBusy(null);
  };

  const handleDeparture = async () => {
    setBusy('departure');
    const r = await postAction('departure');
    if (r) {
      setToday((p) => (p ? { ...p, departureAt: String(r.at) } : p));
      notify('Départ enregistré — à bientôt !');
    }
    setBusy(null);
  };

  /* ── Checklist par zone ── */
  const toggleTask = async (zoneKey: string, task: string) => {
    const key = `${zoneKey}::${task}`;
    const nowDone = !today?.tasks[key];
    setToday((p) => (p ? { ...p, tasks: { ...p.tasks, [key]: nowDone } } : p));
    await postAction('task', { zone: zoneKey, task, done: nowDone });
    if (nowDone) notify(`« ${task} » terminé ✔`);
  };

  const zoneProgress = useMemo(() => {
    if (!config || !today) return {};
    const out: Record<string, { done: number; total: number }> = {};
    for (const [zoneKey, tasks] of Object.entries(config.checklist)) {
      const done = tasks.filter((t) => today.tasks[`${zoneKey}::${t}`]).length;
      out[zoneKey] = { done, total: tasks.length };
    }
    return out;
  }, [config, today]);

  const totalTasks = useMemo(() => {
    if (!config) return { done: 0, total: 0 };
    let done = 0;
    let total = 0;
    for (const [zoneKey, tasks] of Object.entries(config.checklist)) {
      total += tasks.length;
      done += tasks.filter((t) => today?.tasks[`${zoneKey}::${t}`]).length;
    }
    return { done, total };
  }, [config, today]);

  /* ── Stocks 1 clic ── */
  const alertStock = async (item: string) => {
    setBusy(`supply-${item}`);
    const r = await postAction('supply', { item });
    if (r) {
      notify(`« ${item} » ajouté à la liste de courses 🛒`);
      // Alerte WhatsApp directe pré-remplie (si activée côté foyer)
      if (config?.whatsappAlerts && config?.contactWhatsapp) {
        const wa = config.contactWhatsapp.replace(/[^+\d]/g, '');
        const who = config.contactName || 'le propriétaire';
        const msg = encodeURIComponent(
          `Bonjour ${who}, il n'y a plus de ${item} à la maison. Merci de prévoir un rachat 🙏 (${householdName})`,
        );
        window.open(`https://wa.me/${wa}?text=${msg}`, '_blank');
      }
    }
    setBusy(null);
  };

  /* ── Checklist de départ ── */
  const toggleDeparture = async (task: string) => {
    const nowDone = !today?.departureTasks[task];
    setToday((p) => (p ? { ...p, departureTasks: { ...p.departureTasks, [task]: nowDone } } : p));
    await postAction('departure_task', { task, done: nowDone });
  };

  /* ── Audio : lire la consigne du jour (bonus voix) ── */
  const speakDailyNotes = () => {
    if (!config?.dailyNotes.length || typeof window === 'undefined' || !window.speechSynthesis) return;
    const text = `Consignes du jour : ${config.dailyNotes.join('. ')}`;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'fr-FR';
      utter.rate = 0.95;
      window.speechSynthesis.speak(utter);
    } catch {
      notify('Lecture audio indisponible sur ce téléphone', false);
    }
  };

  /* ── Anomalie ── */
  const addIssuePhoto = async (files: FileList | null) => {
    if (!files?.length) return;
    const photo = await compressPhoto(files[0]);
    setIssuePhotos((p) => (p.length >= 2 ? p : [...p, photo]));
  };

  const submitIssue = async () => {
    if (!issueNote.trim() && issuePhotos.length === 0) {
      notify('Ajoutez une note ou une photo', false);
      return;
    }
    setBusy('issue');
    const r = await postAction('issue', { note: issueNote.trim(), photos: issuePhotos });
    if (r) {
      setIssueNote('');
      setIssuePhotos([]);
      if (today) {
        setToday({
          ...today,
          issues: [
            ...today.issues,
            { note: issueNote.trim(), photos: issuePhotos, at: new Date().toISOString() },
          ],
        });
      }
      notify('Problème signalé — le propriétaire est prévenu 📣');
    }
    setBusy(null);
  };

  /* ── Ménage terminé ── */
  const addDonePhoto = async (files: FileList | null) => {
    if (!files?.length) return;
    const photo = await compressPhoto(files[0]);
    setDonePhotos((p) => (p.length >= 2 ? p : [...p, photo]));
  };

  const confirmDone = async () => {
    setBusy('done');
    const r = await postAction('done', { photos: donePhotos });
    if (r) {
      setToday((p) =>
        p ? { ...p, doneAt: String(r.at), donePhotos } : p,
      );
      setShowDoneModal(false);
      notify('Ménage terminé — merci beaucoup ! 🎉');
    }
    setBusy(null);
  };

  /* ── Contact ── */
  const callHref = config?.contactPhone
    ? `tel:${config.contactPhone.replace(/[^+\d]/g, '')}`
    : null;
  const waHref = config?.contactWhatsapp
    ? `https://wa.me/${config.contactWhatsapp.replace(/[^+\d]/g, '')}`
    : null;

  /* ═══════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════ */
  if (state.status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0b1120] text-white">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="text-sm text-white/60">Chargement du portail ménage…</p>
        </div>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0b1120] p-6 text-white">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <AlertTriangle className="h-10 w-10 text-rose-400" />
          <p className="text-sm text-white/70">{state.message}</p>
          <p className="text-xs text-white/40">Demandez au propriétaire de vérifier le QRcode Femme de ménage.</p>
        </div>
      </main>
    );
  }

  if (!config || !today) return null;

  const greeting = staff?.name
    ? `Bonjour ${staff.name}`
    : config.housekeeperName
      ? `Bonjour ${config.housekeeperName}`
      : 'Bonjour';

  /* ── Écran « Qui êtes-vous ? » : le foyer a du staff actif et
     aucun badge valide n'a été fourni (URL ni localStorage) ── */
  if (showStaffPicker && staffRequired) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b1120] px-4 py-10 text-white">
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className={`fixed left-1/2 top-4 z-[120] w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl ${
                toast.ok
                  ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-950/95 text-rose-200'
              }`}
            >
              {toast.msg}
            </motion.div>
          )}
        </AnimatePresence>
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400/80">
          Portail ménage · {householdName}
        </p>
        <h1 className="mt-2 font-serif text-2xl font-bold">Qui êtes-vous ?</h1>
        <p className="mt-1.5 max-w-xs text-center text-xs leading-relaxed text-white/50">
          Choisissez votre nom : vos pointages et photos seront signés à votre prénom.
        </p>
        <div className="mt-6 grid w-full max-w-sm gap-2.5">
          {staffList.map((s, i) => {
            const color = STAFF_PICKER_COLORS[i % STAFF_PICKER_COLORS.length];
            return (
              <button
                key={s.id}
                onClick={() => void identifyStaff(s)}
                disabled={identifying !== null}
                className="flex min-h-[68px] items-center gap-3 rounded-3xl border border-white/10 bg-white/[0.05] px-4 py-3 text-left transition-all hover:border-white/25 active:scale-[0.98] disabled:opacity-60"
              >
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold"
                  style={{ background: `${color}33`, color }}
                  aria-hidden="true"
                >
                  {s.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-white/90">{s.name}</span>
                  <span className="block text-[11px] text-white/50">
                    {STAFF_ROLE_LABELS[s.role] || s.role}
                  </span>
                </span>
                {identifying === s.id ? (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-amber-300" />
                ) : (
                  <ChevronRight className="h-5 w-5 shrink-0 text-white/30" />
                )}
              </button>
            );
          })}
        </div>
        {staffList.length === 0 && (
          <p className="mt-6 text-center text-xs text-white/50">Aucun personnel enregistré pour le moment.</p>
        )}
        <p className="mt-7 max-w-xs text-center text-[11px] leading-relaxed text-white/30">
          Badge perdu ou téléphone changé ? Scannez simplement votre QR personnel,
          ou demandez au propriétaire de vous en imprimer un nouveau.
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0b1120] pb-16 text-white">
      {/* ── Input photo caché (Avant / Après par zone) ── */}
      <input
        ref={zonePhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleZonePhotoFile(e.target.files);
          e.target.value = '';
        }}
      />

      {/* ── Toast ── */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className={`fixed left-1/2 top-4 z-[120] w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl ${
              toast.ok
                ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-200'
                : 'border-rose-500/40 bg-rose-950/95 text-rose-200'
            }`}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ═══ 1. EN-TÊTE + POINTAGE ═══ */}
      <section className="bg-gradient-to-b from-amber-950/60 to-[#0b1120] px-4 pb-5 pt-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400/80">
          Portail ménage · {householdName}
        </p>
        <h1 className="mt-1.5 font-serif text-2xl font-bold">{greeting} 👋</h1>

        <div className="mt-4 rounded-3xl border border-white/10 bg-white/[0.05] p-4">
          <div className="mb-3 flex items-center justify-between text-xs text-white/60">
            <span className="flex items-center gap-1.5">
              <DoorOpen className="h-3.5 w-3.5 text-emerald-400" />
              Arrivée : <strong className="text-emerald-300">{fmtTime(today.arrivalAt)}</strong>
            </span>
            <span className="flex items-center gap-1.5">
              <LogOut className="h-3.5 w-3.5 text-rose-400" />
              Départ : <strong className="text-rose-300">{fmtTime(today.departureAt)}</strong>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handleArrival}
              disabled={busy === 'arrival' || !!today.arrivalAt}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl text-sm font-bold transition-all ${
                today.arrivalAt
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-500 text-[#04201c] active:scale-[0.98]'
              } disabled:opacity-60`}
            >
              {busy === 'arrival' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <DoorOpen className="h-5 w-5" />
              )}
              {today.arrivalAt ? `Arrivée ${fmtTime(today.arrivalAt)}` : 'Je arrive'}
            </button>
            <button
              onClick={handleDeparture}
              disabled={busy === 'departure' || !!today.departureAt}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl text-sm font-bold transition-all ${
                today.departureAt
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-rose-500/90 text-white active:scale-[0.98]'
              } disabled:opacity-60`}
            >
              {busy === 'departure' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <LogOut className="h-5 w-5" />
              )}
              {today.departureAt ? `Départ ${fmtTime(today.departureAt)}` : 'Je pars'}
            </button>
          </div>
        </div>
      </section>

      <div className="space-y-5 px-4 pt-2">
        {/* ═══ BANDEAU IDENTIFICATION STAFF ═══ */}
        {staff && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-violet-500/30 bg-violet-500/10 px-3.5 py-2.5">
            <p className="text-[11px] text-violet-200">
              Vous êtes identifié(e) comme <strong className="font-bold">{staff.name}</strong>
            </p>
            <button
              onClick={() => setShowStaffPicker(true)}
              className="shrink-0 text-[10px] font-semibold text-white/45 underline underline-offset-2"
            >
              Ce n&apos;est pas vous ?
            </button>
          </div>
        )}

        {/* ═══ 2. CONSIGNE DU JOUR / PRIORITÉS ═══ */}
        {config.dailyNotes.length > 0 && (
          <section className="overflow-hidden rounded-3xl border border-amber-500/40 bg-amber-500/10">
            <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400">
                <Sparkles className="h-3.5 w-3.5" />
                Consigne du jour · Priorités
              </p>
              <button
                onClick={speakDailyNotes}
                className="flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold text-amber-300 active:scale-95"
              >
                <Volume2 className="h-3 w-3" />
                Écouter
              </button>
            </div>
            <ul className="space-y-1.5 px-4 pb-4 pt-2">
              {config.dailyNotes.map((note, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 rounded-xl bg-black/25 px-3 py-2.5 text-sm font-medium text-amber-100"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/25 text-[11px] font-bold text-amber-300">
                    {i + 1}
                  </span>
                  {note}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ═══ 3. CHECKLIST PAR ZONE ═══ */}
        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-300">
              <ListChecks className="h-3.5 w-3.5" />
              Checklist par zone
            </p>
            <span className="rounded-full bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold text-cyan-300">
              {totalTasks.done}/{totalTasks.total}
            </span>
          </div>
          {/* Barre de progression globale */}
          <div className="mb-4 h-2 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
              animate={{ width: `${totalTasks.total ? (totalTasks.done / totalTasks.total) * 100 : 0}%` }}
              transition={{ duration: 0.4 }}
            />
          </div>

          <div className="space-y-2.5">
            {Object.entries(config.checklist).map(([zoneKey, tasks]) => {
              const meta = zoneMeta(zoneKey);
              const prog = zoneProgress[zoneKey] || { done: 0, total: tasks.length };
              const complete = prog.total > 0 && prog.done === prog.total;
              const open = openZone === zoneKey;
              return (
                <div
                  key={zoneKey}
                  className={`overflow-hidden rounded-2xl border transition-colors ${
                    complete
                      ? 'border-emerald-500/40 bg-emerald-500/[0.07]'
                      : 'border-white/10 bg-black/25'
                  }`}
                >
                  <button
                    onClick={() => setOpenZone(open ? null : zoneKey)}
                    className="flex w-full items-center justify-between px-3.5 py-3"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="text-lg">{meta.emoji}</span>
                      <span className="text-sm font-semibold text-white/90">{meta.label}</span>
                      {complete && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-white/50">
                        {prog.done}/{prog.total}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-white/40 transition-transform ${open ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </button>
                  <AnimatePresence>
                    {open && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25 }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-1.5 px-3 pb-3">
                          {tasks.map((task) => {
                            const key = `${zoneKey}::${task}`;
                            const checked = !!today.tasks[key];
                            return (
                              <button
                                key={key}
                                onClick={() => toggleTask(zoneKey, task)}
                                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-[13px] font-medium transition-all active:scale-[0.99] ${
                                  checked
                                    ? 'bg-emerald-500/15 text-emerald-200 line-through opacity-75'
                                    : 'bg-white/[0.06] text-white/85 hover:bg-white/[0.1]'
                                }`}
                              >
                                {checked ? (
                                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                                ) : (
                                  <Circle className="h-5 w-5 shrink-0 text-white/35" />
                                )}
                                {task}
                              </button>
                            );
                          })}
                          {/* Photos AVANT / APRÈS — preuves pour la famille */}
                          <div className="mt-1 flex gap-2">
                            {(
                              [
                                { phase: 'photo_before' as const, label: 'Avant', cls: 'border-violet-500/40 bg-violet-500/15 text-violet-300' },
                                { phase: 'photo_after' as const, label: 'Après', cls: 'border-teal-500/40 bg-teal-500/15 text-teal-300' },
                              ]
                            ).map(({ phase, label, cls }) => {
                              const count = today.zonePhotos.filter(
                                (zp) => zp.zone === zoneKey && zp.phase === (phase === 'photo_before' ? 'avant' : 'apres'),
                              ).length;
                              return (
                                <button
                                  key={phase}
                                  onClick={() => openZonePhoto(zoneKey, phase)}
                                  disabled={zonePhotoBusy !== null}
                                  className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all active:scale-[0.98] disabled:opacity-50 ${cls}`}
                                >
                                  {zonePhotoBusy === `${zoneKey}:${phase}` ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Camera className="h-4 w-4" />
                                  )}
                                  Photo {label}{count > 0 ? ` (${count})` : ''}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </section>

        {/* ═══ 4. PRODUITS, MATÉRIEL & SÉCURITÉ ═══ */}
        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-sky-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Produits, matériel &amp; sécurité
          </p>
          {config.supplies.equipment && (
            <div className="mb-3 rounded-2xl border border-sky-500/25 bg-sky-500/[0.08] p-3.5">
              <p className="mb-1 text-xs font-bold text-sky-300">📍 Emplacement du matériel</p>
              <p className="text-[13px] leading-relaxed text-white/75">{config.supplies.equipment}</p>
            </div>
          )}
          {config.supplies.productSheets && config.supplies.productSheets.length > 0 && (
            <div className="mb-3 grid grid-cols-1 gap-2">
              <p className="text-xs font-bold text-white/60">Quel produit pour quelle surface</p>
              {config.supplies.productSheets.map((sheet, i) => (
                <div
                  key={i}
                  className="flex items-start gap-3 rounded-2xl bg-black/25 px-3.5 py-3"
                >
                  <span className="text-xl leading-none">{sheet.icon || '🧴'}</span>
                  <div>
                    <p className="text-[13px] font-semibold text-white/90">{sheet.title}</p>
                    <p className="text-xs text-white/60">{sheet.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          {config.supplies.colorCodes && config.supplies.colorCodes.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold text-white/60">Tri des chiffons / serpillières</p>
              <div className="grid grid-cols-3 gap-2">
                {config.supplies.colorCodes.map((cc, i) => (
                  <div
                    key={i}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-white/10 bg-black/25 px-2 py-2.5 text-center"
                  >
                    <Brush
                      className="h-5 w-5"
                      style={{
                        color:
                          cc.color?.toLowerCase().includes('rouge')
                            ? '#f87171'
                            : cc.color?.toLowerCase().includes('bleu')
                              ? '#60a5fa'
                              : cc.color?.toLowerCase().includes('jaune')
                                ? '#facc15'
                                : cc.color?.toLowerCase().includes('vert')
                                  ? '#34d399'
                                  : '#e2e8f0',
                      }}
                    />
                    <p className="text-[11px] font-bold text-white/85">{cc.color}</p>
                    <p className="text-[10px] text-white/55">{cc.usage}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ═══ 5. STOCKS — 1 CLIC ═══ */}
        {config.stockItems.length > 0 && (
          <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <p className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-orange-300">
              <PackageX className="h-3.5 w-3.5" />
              Plus de produit ? 1 clic
            </p>
            <p className="mb-3 text-[11px] text-white/50">
              Un clic prévient {config.contactName || 'le propriétaire'} et ajoute à la liste de courses.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {config.stockItems.map((item) => {
                const already = today.supplies.some((s) => s.item === item);
                return (
                  <button
                    key={item}
                    onClick={() => alertStock(item)}
                    disabled={busy === `supply-${item}`}
                    className={`flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-3 text-[13px] font-bold transition-all active:scale-[0.98] ${
                      already
                        ? 'border border-orange-500/40 bg-orange-500/10 text-orange-300'
                        : 'bg-orange-500/90 text-[#2d1200]'
                    }`}
                  >
                    {busy === `supply-${item}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PackageX className="h-4 w-4 shrink-0" />
                    )}
                    <span className="text-center leading-tight">
                      {already ? `“${item}” signalé ✓` : `Plus de ${item.toLowerCase()}`}
                    </span>
                  </button>
                );
              })}
            </div>
            {today.supplies.length > 0 && (
              <p className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-[11px] text-white/55">
                Signales du jour : {today.supplies.map((s) => s.item).join(', ')}
              </p>
            )}
          </section>
        )}

        {/* ═══ 6. ANOMALIE & PREUVE VISUELLE ═══ */}
        <section className="rounded-3xl border border-rose-500/25 bg-rose-500/[0.06] p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Signaler un problème
          </p>
          <textarea
            value={issueNote}
            onChange={(e) => setIssueNote(e.target.value)}
            rows={2}
            placeholder="Ampoule grillée, fuite sous l'évier, télécommande cassée, tâche tenace…"
            className="w-full resize-none rounded-2xl border border-white/10 bg-black/30 px-3.5 py-3 text-[13px] text-white placeholder:text-white/35 focus:border-rose-500/50 focus:outline-none"
          />
          <div className="mt-2.5 flex items-center gap-2">
            <input
              ref={issueInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                void addIssuePhoto(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              onClick={() => issueInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2.5 text-xs font-semibold text-white/80 active:scale-95"
            >
              <Camera className="h-4 w-4" />
              Photo{issuePhotos.length ? ` (${issuePhotos.length}/2)` : ''}
            </button>
            <button
              onClick={submitIssue}
              disabled={busy === 'issue'}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500/90 px-3 py-2.5 text-xs font-bold text-white active:scale-[0.98] disabled:opacity-50"
            >
              {busy === 'issue' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Envoyer le signalement
            </button>
          </div>
          {issuePhotos.length > 0 && (
            <div className="mt-2 flex gap-2">
              {issuePhotos.map((p, i) => (
                <div key={i} className="relative h-16 w-16 overflow-hidden rounded-xl border border-white/15">
                  <img src={p} alt="preuve" className="h-full w-full object-cover" />
                  <button
                    onClick={() => setIssuePhotos((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70"
                    aria-label="Retirer la photo"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {today.issues.length > 0 && (
            <p className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-[11px] text-white/55">
              {today.issues.length} signalement{today.issues.length > 1 ? 's' : ''} envoyé
              {today.issues.length > 1 ? 's' : ''} aujourd&apos;hui ✓
            </p>
          )}
        </section>

        {/* ═══ MÉNAGE TERMINÉ (preuve visuelle) ═══ */}
        <button
          onClick={() => setShowDoneModal(true)}
          disabled={!!today.doneAt}
          className={`flex w-full items-center justify-center gap-2 rounded-3xl py-4 text-base font-bold transition-all active:scale-[0.99] ${
            today.doneAt
              ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-[#04201c] shadow-[0_0_24px_rgba(52,211,153,0.3)]'
          }`}
        >
          {today.doneAt ? (
            <>
              <CheckCircle2 className="h-5 w-5" />
              Ménage terminé à {fmtTime(today.doneAt)} 🎉
            </>
          ) : (
            <>
              <CheckCircle2 className="h-5 w-5" />
              Ménage terminé
            </>
          )}
        </button>

        {/* ═══ 7. INFOS PRATIQUES & CONTACT ═══ */}
        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-300">
            <HeartHandshake className="h-3.5 w-3.5" />
            Contact &amp; consignes de départ
          </p>
          {(callHref || waHref) && (
            <div className="mb-4 grid grid-cols-2 gap-2">
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#25D366]/90 text-[13px] font-bold text-[#04201c] active:scale-[0.98]"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </a>
              )}
              {callHref && (
                <a
                  href={callHref}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-sky-500/90 text-[13px] font-bold text-[#04201c] active:scale-[0.98]"
                >
                  <Phone className="h-4 w-4" />
                  Appeler {config.contactName || ''}
                </a>
              )}
            </div>
          )}
          {config.departure.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold text-white/60">
                Avant de partir — checklist finale
              </p>
              <div className="space-y-1.5">
                {config.departure.map((task) => {
                  const checked = !!today.departureTasks[task];
                  return (
                    <button
                      key={task}
                      onClick={() => toggleDeparture(task)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-[13px] font-medium transition-all active:scale-[0.99] ${
                        checked
                          ? 'bg-emerald-500/15 text-emerald-200 line-through opacity-75'
                          : 'bg-white/[0.06] text-white/85'
                      }`}
                    >
                      {checked ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                      ) : (
                        <Circle className="h-5 w-5 shrink-0 text-white/35" />
                      )}
                      {task}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <p className="pt-2 text-center text-[11px] text-white/30">
          Maellis — QR Femme de ménage · {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
      </div>

      {/* ═══ MODALE MÉNAGE TERMINÉ ═══ */}
      <AnimatePresence>
        {showDoneModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center"
            onClick={() => setShowDoneModal(false)}
          >
            <motion.div
              initial={{ y: 40, scale: 0.96 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 40, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#101828] p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="mb-1 flex items-center gap-2 font-serif text-lg font-bold text-white">
                <ClipboardList className="h-5 w-5 text-emerald-400" />
                Ménage terminé ?
              </h2>
              <p className="mb-4 text-xs text-white/55">
                Ajoutez 1-2 photos des pièces principales (preuve visuelle) puis validez.
              </p>
              <input
                ref={doneInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  void addDonePhoto(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className="mb-4 flex gap-2">
                <button
                  onClick={() => doneInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2.5 text-xs font-semibold text-white/80"
                >
                  <Camera className="h-4 w-4" />
                  Ajouter une photo ({donePhotos.length}/2)
                </button>
                {donePhotos.map((p, i) => (
                  <div key={i} className="relative h-16 w-16 overflow-hidden rounded-xl border border-white/15">
                    <img src={p} alt="pièce" className="h-full w-full object-cover" />
                    <button
                      onClick={() => setDonePhotos((prev) => prev.filter((_, j) => j !== i))}
                      className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70"
                      aria-label="Retirer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                onClick={confirmDone}
                disabled={busy === 'done'}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 py-3.5 text-sm font-bold text-[#04201c] disabled:opacity-50"
              >
                {busy === 'done' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Valider la fin du ménage
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
