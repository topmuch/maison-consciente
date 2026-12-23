'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MapPin,
  Utensils,
  Bed,
  Bath,
  Sofa,
  DoorOpen,
  Lamp,
  WashingMachine,
  Sun,
  Warehouse,
  Gamepad2,
  Flower2,
  Coffee,
  Loader2,
  AlertCircle,
  Home,
  RefreshCw,
  Users,
  ShieldCheck,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';
import { ScanVoiceAssistant } from '@/components/voice/scan-voice-assistant';
import { VoiceMuteButton } from '@/components/voice/voice-mute-button';
import { WifiCard, MemberAvatar, type WifiSecret } from '@/components/scan/family-widgets';
import { AdminPanel } from '@/components/scan/admin-panel';
import { SoundBed } from '@/components/ambient/sound-bed';

/* ═══════════════════════════════════════════════════════════════
   HUB MAISON « CONTRÔLE DE LA MAISON » — design Maellis premium

   Vue partagée /maison/[code] (QR maître) et TABLETTE
   (/display/[token] par défaut). Liste toutes les zones du foyer
   en tuiles photo ; au clic, portail de la zone (/scan/{slug}).

   Design system Maellis (variables locales à ce composant) :
   fond profond #0a0712, teal #22e3c0, corail #ff7a59, police Sora,
   glassmorphism. 100 % données réelles de l'API /api/maison/{code} :
   nom du foyer, zones (compteurs d'interactions en badges corail,
   messages d'affichage), MÉTÉO du foyer (Open-Meteo) et FAMILLE
   À LA MAISON (statuts de présence réels).

   Responsive (maquette validée) :
   • Mobile  <768px  → hero météo « Ma Maison » + liste de tuiles
     photo (image RÉELLE à gauche) + badges corail, tailles XXL
   • Tablette 768-1399 → bento 2 colonnes : carte météo + carte
     « Famille à la maison » (avatars + statuts réels) + tuiles photo
   • TV ≥1400px → horloge + météo en haut, carrousel de grandes
     tuiles photo, anneau de focus teal, navigation flèches
     télécommande (texte x1.5), orbe « Appuyez pour parler »
   ═══════════════════════════════════════════════════════════════ */

/* ── Design tokens Maellis (scope hub, n'influencent pas le reste de l'app) ── */
const HUB_BG =
  'radial-gradient(120% 120% at 20% 0%, #1b1130 0%, #0a0712 60%), radial-gradient(900px 600px at 90% 110%, rgba(255,122,89,0.10), transparent 55%), #0a0712';
const TEAL = '#22e3c0';
const CORAL = '#ff7a59';

const ZONE_ICONS: Record<string, React.ElementType> = {
  utensils: Utensils,
  kitchen: Utensils,
  bed: Bed,
  bath: Bath,
  sofa: Sofa,
  couch: Sofa,
  door: DoorOpen,
  dooropen: DoorOpen,
  lamp: Lamp,
  washer: WashingMachine,
  washingmachine: WashingMachine,
  sun: Sun,
  warehouse: Warehouse,
  garage: Warehouse,
  gamepad: Gamepad2,
  gamepad2: Gamepad2,
  flower: Flower2,
  flower2: Flower2,
  coffee: Coffee,
  home: Home,
  mapPin: MapPin,
};

const ZONE_COLORS: Record<string, string> = {
  gold: '#00e5d0',
  copper: '#ff6b4a',
  violet: '#8b5cf6',
  emerald: '#34d399',
  rose: '#fb7185',
  sky: '#38bdf8',
};

/* ── Photos réelles des pièces (public/maellis) — mapping par mots-clés ── */
const ROOM_PHOTOS: Array<{ match: RegExp; photo: string }> = [
  { match: /cuisine|kitchen/i, photo: '/maellis/cuisine.jpg' },
  { match: /chambre|bedroom|lit\b|bed\b|couch|sofa/i, photo: '/maellis/chambre.jpg' },
  { match: /salle de bain|bain|bathroom|douche|shower|wc\b|toilette/i, photo: '/maellis/salle-de-bain.jpg' },
  { match: /salle [àa] manger|dining/i, photo: '/maellis/salle-a-manger.jpg' },
  { match: /bureau|office|étude|etude|desk/i, photo: '/maellis/bureau.jpg' },
  { match: /atelier|workshop|bricolage/i, photo: '/maellis/atelier.jpg' },
  { match: /terrasse|terrace|jardin|garden|patio/i, photo: '/maellis/terrasse.jpg' },
  { match: /garage|parking/i, photo: '/maellis/garage.jpg' },
  { match: /entr[ée]e|hall|porch/i, photo: '/maellis/entree.jpg' },
  { match: /salon|living|séjour|sejour/i, photo: '/maellis/salon.jpg' },
];

function roomPhoto(name: string): string | null {
  const hit = ROOM_PHOTOS.find((r) => r.match.test(name));
  return hit ? hit.photo : null;
}

function accentOf(zone: MaisonZone): string {
  const byName = ZONE_COLORS[zone.color];
  if (byName) return byName;
  if (zone.color && zone.color.startsWith('#')) return zone.color;
  return TEAL;
}

/* ── Ordre canonique des onglets du hub (demande du foyer) :
      Entrée → Salon → Chambre → Cuisine → Salle de bain → … ── */
const ROOM_ORDER: Array<{ re: RegExp; rank: number }> = [
  { re: /entr[ée]e|hall|couloir/i, rank: 0 },
  { re: /salon|séjour|sejour|living/i, rank: 1 },
  { re: /chambre|bedroom/i, rank: 2 },
  { re: /cuisine|kitchen/i, rank: 3 },
  { re: /salle de bain|bain|bathroom|douche|wc\b|toilette/i, rank: 4 },
  { re: /bureau|office/i, rank: 5 },
  { re: /salle [àa] manger|dining/i, rank: 6 },
  { re: /terrasse|terrace|jardin|garage|patio|ext/i, rank: 7 },
  { re: /jeux|game|atelier|bricolage|buanderie|wash/i, rank: 8 },
];

function roomOrderRank(name: string): number {
  for (const { re, rank } of ROOM_ORDER) if (re.test(name)) return rank;
  return 9;
}

/* ── Présence unifiée : couleur du point par état de scan réel
      (même source que FamilyPresenceCard du portail) ── */
const STATE_COLORS: Record<string, string> = {
  present: '#34d399',   // vert — scan < 2 h
  en_route: '#22e3c0',  // teal — GPS en route
  recent: '#fbbf24',    // ambre — vu il y a 2-4 h
  absent: '#64748b',    // gris — absent
};

/* ═══════════════════════════════════════════════════════════════
   ONGLET ADMIN DU QR MAISON — modification du système par téléphone

   Deux onglets au scan du QR Maison : « Maison » (pièces du foyer)
   et « Admin » (propriétaire). L'onglet Admin est PROTÉGÉ : il faut
   le code du QR personnel du propriétaire (MQLS-…) — l'API
   /api/admin/qr revérifie le statut propriétaire côté serveur à
   CHAQUE requête, une simple visite de la page ne permet rien.
   Une fois validé, le code est gardé en localStorage : les visites
   suivantes ouvrent le panneau admin directement.
   ═══════════════════════════════════════════════════════════════ */

const OWNER_TOKEN_KEY = 'maellis-owner-token';

/* Vérifie un token QR personnel auprès de l'API admin */
async function verifyOwnerToken(token: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/qr?token=${encodeURIComponent(token)}`);
    const json = (await res.json().catch(() => ({}))) as { success?: boolean };
    return res.ok && json.success === true;
  } catch {
    return false;
  }
}

/* ── Porte d'identification propriétaire (affichée si aucun code valide) ── */
function AdminGate({ onUnlocked, onBack, householdName }: { onUnlocked: (token: string) => void; onBack: () => void; householdName: string }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const t = value.trim();
    if (!t) {
      setError('Collez le code inscrit sur votre QR personnel');
      return;
    }
    setBusy(true);
    setError('');
    const ok = await verifyOwnerToken(t);
    if (ok) {
      onUnlocked(t);
      return;
    }
    setBusy(false);
    setError('Code non reconnu ou compte non propriétaire du foyer');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="mx-auto w-full max-w-md"
    >
      <div
        className="rounded-3xl border border-[#d4a853]/25 p-6 backdrop-blur-xl sm:p-8"
        style={{ background: 'linear-gradient(160deg, rgba(212,168,83,0.14), rgba(255,255,255,0.03))' }}
      >
        <div className="mb-5 flex items-center gap-3">
          <div
            className="flex shrink-0 items-center justify-center rounded-2xl"
            style={{ background: 'rgba(212,168,83,0.16)', height: 52, width: 52 }}
          >
            <ShieldCheck className="h-7 w-7" style={{ color: '#d4a853' }} />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white">Modification du système</h2>
            <p className="text-[13px] text-white/55">Espace réservé au propriétaire de la maison</p>
          </div>
        </div>

        <p className="mb-4 text-[14px] leading-relaxed text-white/70">
          Renommez vos pièces, gérez la famille et les réglages du foyer directement
          depuis ce téléphone. Identifiez-vous avec le code inscrit sur votre
          QR personnel (page de membre, format MQLS-…).
        </p>

        <label
          htmlFor="admin-owner-token"
          className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.18em] text-[#d4a853]"
        >
          Code du QR personnel
        </label>
        <input
          id="admin-owner-token"
          type="text"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }}
          placeholder="MQLS-…"
          className="w-full rounded-xl border border-white/[0.12] bg-black/30 px-4 text-[15px] text-white placeholder-white/25 backdrop-blur-xl focus:outline-none focus:border-[#d4a853]/60"
          style={{ height: 50 }}
        />

        {error && (
          <p className="mt-2.5 rounded-xl border border-[#ff7a59]/30 bg-[#ff7a59]/10 px-3.5 py-2.5 text-[13px] text-[#ffb19c]">
            {error}
          </p>
        )}

        <button
          onClick={() => void submit()}
          disabled={busy}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-[#0a0712] transition-opacity disabled:opacity-60"
          style={{ background: 'linear-gradient(135deg, #d4a853, #e6c07a)', boxShadow: '0 8px 24px -8px rgba(212,168,83,0.55)' }}
        >
          {busy ? (
            <Loader2 className="h-4.5 w-4.5 animate-spin" />
          ) : (
            <KeyRound className="h-4.5 w-4.5" />
          )}
          {busy ? 'Vérification…' : 'Déverrouiller le mode Admin'}
        </button>

        <p className="mt-3 text-center text-[12px] leading-relaxed text-white/40">
          Votre code se trouve sur votre QR personnel (page « {householdName} » scannée
          par les membres de la famille) ou dans le dashboard, onglet Famille.
        </p>

        <button
          onClick={onBack}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.10] text-[14px] font-medium text-white/70 transition-colors hover:bg-white/[0.05]"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour aux pièces de la maison
        </button>
      </div>
    </motion.div>
  );
}

/* ── Contenu de l'onglet Admin : restauration auto + porte + panneau plein écran ── */
function AdminTabContent({ onBack, onDataChanged, householdName }: { onBack: () => void; onDataChanged: () => void; householdName: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  /* Restauration automatique : code propriétaire déjà validé sur ce téléphone */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = typeof window !== 'undefined' ? localStorage.getItem(OWNER_TOKEN_KEY) : null;
      if (!saved) {
        if (!cancelled) setChecked(true);
        return;
      }
      const ok = await verifyOwnerToken(saved);
      if (cancelled) return;
      if (ok) setToken(saved);
      else {
        try { localStorage.removeItem(OWNER_TOKEN_KEY); } catch { /* localStorage indisponible */ }
        setChecked(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (token) {
    /* Panneau admin PLEIN ÉCRAN (z-[80]) — au-dessus du hub */
    return <AdminPanel token={token} onClose={onBack} onDataChanged={onDataChanged} />;
  }
  if (!checked) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin" style={{ color: '#d4a853' }} />
      </div>
    );
  }
  return (
    <AdminGate
      onUnlocked={(t) => {
        try { localStorage.setItem(OWNER_TOKEN_KEY, t); } catch { /* localStorage indisponible */ }
        setToken(t);
      }}
      onBack={onBack}
      householdName={householdName}
    />
  );
}

function stateColor(state: string): string {
  return STATE_COLORS[state] || STATE_COLORS.absent;
}

interface MaisonZone {
  id: string;
  name: string;
  icon: string;
  color: string;
  qrCode: string;
  displayMessage: string | null;
  interactionCount: number;
}

interface HubWeather {
  temp: number;
  condition: string;
  icon: string;
  humidity?: number;
  windSpeed?: number;
}

interface HubFamilyMember {
  id: string;
  name: string;
  avatarColor: string;
  avatarUrl?: string;
  /** État de présence réel (scans) : présent · en_route · récent · absent */
  state: 'present' | 'recent' | 'absent' | 'en_route';
  /** Texte lisible (« Salon », « Vu il y a 2 h 30 », « En route »…) */
  statusText: string;
  role: string;
}

type MaisonState =
  | { status: 'loading' }
  | {
      status: 'success';
      householdName: string;
      zones: MaisonZone[];
      weather: HubWeather | null;
      family: HubFamilyMember[];
      wifi: WifiSecret | null;
    }
  | { status: 'error'; message: string };

export function MaisonHubView({ code }: { code: string }) {
  const [state, setState] = useState<MaisonState>({ status: 'loading' });
  const [clock, setClock] = useState('--:--');
  const [tab, setTab] = useState<'maison' | 'admin'>('maison');
  const rootRef = useRef<HTMLDivElement>(null);

  /* ── Horloge réelle ── */
  useEffect(() => {
    const tick = () =>
      setClock(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const applyData = (data: {
    success: boolean;
    error?: string;
    household?: { name: string };
    weather?: HubWeather | null;
    family?: HubFamilyMember[];
    wifi?: WifiSecret | null;
    zones?: MaisonZone[];
  }) => {
    if (!data.success) {
      setState({
        status: 'error',
        message:
          data?.error === 'Maison non trouvée'
            ? "Cette maison n'est pas reconnue. Vérifiez le QR code."
            : data?.error || 'Une erreur est survenue.',
      });
      return;
    }
    setState({
      status: 'success',
      householdName: data.household?.name || 'Maison',
      zones: data.zones || [],
      weather: data.weather ?? null,
      family: data.family ?? [],
      wifi: data.wifi ?? null,
    });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/maison/${encodeURIComponent(code)}`);
        const data = await res.json();
        if (cancelled) return;
        applyData(data);
      } catch {
        if (!cancelled) {
          setState({ status: 'error', message: 'Connexion impossible. Vérifiez votre réseau.' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  const retryMaison = () => {
    setState({ status: 'loading' });
    (async () => {
      try {
        const res = await fetch(`/api/maison/${encodeURIComponent(code)}`);
        const data = await res.json();
        applyData(data);
      } catch {
        setState({ status: 'error', message: 'Connexion impossible. Vérifiez votre réseau.' });
      }
    })();
  };

  /* ── TV 10-foot : navigation flèches (télécommande) ──
     Flèches = focus suivant/précédent parmi les éléments focusables
     visibles du hub ; Entrée suit le comportement natif des <a>. */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    const root = rootRef.current;
    if (!root) return;
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'),
    ).filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;
    const current = focusables.indexOf(document.activeElement as HTMLElement);
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const next = current < 0 ? 0 : (current + (forward ? 1 : -1) + focusables.length) % focusables.length;
    e.preventDefault();
    const target = focusables[next];
    target.focus();
    target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const zones = state.status === 'success' ? state.zones : [];
  const householdName = state.status === 'success' ? state.householdName : 'Maison';
  const weather = state.status === 'success' ? state.weather : null;
  const family = state.status === 'success' ? state.family : [];
  const wifi = state.status === 'success' ? state.wifi : null;
  // Présence unifiée : comptage par état de scan réel (pas de « hors ligne »
  // ET « en ligne » mélangés — même logique que le portail)
  const homeCount = family.filter(
    (f) => f.state === 'present' || f.state === 'en_route',
  ).length;

  /* ── Onglets zones triés (Entrée → Salon → Chambre → Cuisine → Bain…) ── */
  const sortedZones = useMemo(
    () =>
      [...zones].sort(
        (a, b) => roomOrderRank(a.name) - roomOrderRank(b.name) || a.name.localeCompare(b.name),
      ),
    [zones],
  );
  /* Zone active : sert de FOND plein écran façon portail (hover/focus) */
  const [activeIdx, setActiveIdx] = useState(0);
  const activeZone = sortedZones[Math.min(activeIdx, Math.max(sortedZones.length - 1, 0))];
  const activePhoto = activeZone ? roomPhoto(activeZone.name) : null;
  const activeAccent = activeZone ? accentOf(activeZone) : TEAL;
  const ActiveZoneIcon = activeZone
    ? ZONE_ICONS[activeZone.icon.toLowerCase()] || MapPin
    : Home;

  const voiceSlug = sortedZones[0]?.qrCode ?? '';


  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className="maellis-hub min-h-screen"
      style={{
        background: HUB_BG,
        fontFamily: "'Sora', 'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      {/* Polices Sora + Playfair Display (titres façon maquette hôtel) — scope hub */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sora:wght@300;400;600;700&family=Playfair+Display:wght@600;700&display=swap" />
      <style>{`
        .maellis-hub a:focus-visible,
        .maellis-hub button:focus-visible {
          outline: 3px solid ${TEAL};
          outline-offset: 2px;
        }
        .maellis-hub .tv-tile:focus-visible {
          outline: none;
          border-color: ${TEAL};
          box-shadow: 0 0 0 3px ${TEAL}, 0 0 40px -8px rgba(34,227,192,.45);
          transform: translateY(-6px) scale(1.02);
        }
        .maellis-hub .tv-row::-webkit-scrollbar { display: none; }
        .maellis-hub .tv-row { scrollbar-width: none; }
      `}</style>

      <div className="relative z-10 mx-auto w-full max-w-[1800px] px-5 pb-32 pt-6 min-[1400px]:px-12 min-[1400px]:pb-40 min-[1400px]:pt-10">
        {/* ─── Brand header ─── */}
        <motion.header
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          /* relative z-30 : le fond photo plein écran (fixed, dans le bloc
             success transformé par framer-motion) peint AU-DESSUS d'un
             header statique — ce contexte garantit le logo toujours visible */
          className="relative z-30 mb-5 flex items-center justify-between gap-3 min-[1400px]:mb-8"
        >
          {/* Logo QRdomotik (blanc) dans un cartouche sombre — lisible sur
              n'importe quel fond (photo plein écran, dégradés) */}
          <div className="rounded-2xl border border-white/[0.10] bg-black/45 px-3.5 py-2.5 backdrop-blur-xl">
            <img
              src="/qrdomotik-logo-white.png"
              alt="QRdomotik"
              draggable={false}
              className="h-7 w-auto min-[1400px]:h-10"
            />
          </div>
          <div className="flex items-center gap-2.5">
            {/* Météo réelle du foyer — chip visible dès qu'elle est disponible */}
            {weather && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-2 text-[15px] font-semibold text-white backdrop-blur-xl min-[1400px]:px-4 min-[1400px]:text-base">
                <span aria-hidden className="text-[17px]">{weather.icon}</span>
                {weather.temp}°C
              </span>
            )}
            <span
              className="rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-2 text-[15px] font-semibold text-white backdrop-blur-xl min-[1400px]:px-4 min-[1400px]:py-2 min-[1400px]:text-lg"
              aria-label="Heure locale"
            >
              {clock}
            </span>
          </div>
        </motion.header>

        <AnimatePresence mode="wait">
          {/* ─── LOADING ─── */}
          {state.status === 'loading' && (
            <motion.div
              key="loading"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex flex-col items-center gap-5 py-16"
            >
              <div className="relative">
                <div
                  className="h-20 w-20 animate-pulse rounded-3xl border"
                  style={{ borderColor: 'rgba(34,227,192,0.35)', background: 'rgba(34,227,192,0.08)' }}
                />
                <Loader2 className="absolute inset-0 m-auto h-8 w-8 animate-spin" style={{ color: TEAL }} />
              </div>
              <p className="text-sm tracking-wide text-white/60">Connexion à la maison…</p>
            </motion.div>
          )}

          {/* ─── ERROR ─── */}
          {state.status === 'error' && (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mx-auto w-full max-w-sm rounded-3xl border border-[#ff7a59]/30 bg-[#ff7a59]/[0.06] p-7 text-center backdrop-blur-xl"
            >
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff7a59]/15">
                <AlertCircle className="h-7 w-7 text-[#ff7a59]" />
              </div>
              <h1 className="mb-2 text-lg font-semibold text-white">Maison introuvable</h1>
              <p className="mb-6 text-sm leading-relaxed text-white/60">{state.message}</p>
              <div className="flex flex-col gap-2.5">
                <button
                  onClick={retryMaison}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff7a59]/15 text-sm font-semibold text-[#ff9a7b] transition-colors hover:bg-[#ff7a59]/25"
                >
                  <RefreshCw className="h-4 w-4" />
                  Réessayer
                </button>
                <Link
                  href="/"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
                >
                  <Home className="h-4 w-4" />
                  Retour à l&apos;accueil
                </Link>
              </div>
            </motion.div>
          )}

          {/* ─── SUCCESS ─── */}
          {state.status === 'success' && (
            <motion.div
              key="success"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* ═══ FOND PHOTO PLEIN ÉCRAN façon PORTAIL — photo de la pièce
                  active (change au survol/focus des onglets) — md+ uniquement ═══ */}
              <div className="hidden md:block" aria-hidden>
                <div className="fixed inset-0 z-0">
                  {activePhoto ? (
                     
                    <img
                      src={activePhoto}
                      alt=""
                      className="h-full w-full object-cover transition-opacity duration-700"
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{
                        background: `linear-gradient(160deg, ${activeAccent}2e 0%, rgba(20,16,32,0.92) 55%, #0a0712 100%)`,
                      }}
                    >
                      <ActiveZoneIcon
                        className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 opacity-30 min-[1400px]:h-32 min-[1400px]:w-32"
                        style={{ color: activeAccent }}
                      />
                    </div>
                  )}
                  {/* Voiles de lisibilité (haut + bas + teinte accent) — comme le portail */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background: 'linear-gradient(180deg, rgba(10,7,18,0.55) 0%, rgba(10,7,18,0.30) 40%, rgba(10,7,18,0.94) 100%)',
                    }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{ background: `radial-gradient(1200px 800px at 50% -10%, ${activeAccent}20, transparent 60%)` }}
                  />
                </div>
              </div>

              {/* ═══ ONGLETS MAISON / ADMIN (demande foyer : 2 onglets au scan du QR
                  Maison — pièces du foyer + modification du système par téléphone) ═══ */}
              <div
                role="tablist"
                aria-label="Vue du QR Maison"
                className="mb-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.05] p-1.5 backdrop-blur-xl min-[1400px]:mx-auto min-[1400px]:mb-10 min-[1400px]:max-w-xl min-[1400px]:gap-2 min-[1400px]:p-2"
              >
                <button
                  role="tab"
                  aria-selected={tab === 'maison'}
                  onClick={() => setTab('maison')}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-4 text-[16px] font-bold transition-all duration-300 min-[1400px]:min-h-[64px] min-[1400px]:text-[22px]"
                  style={
                    tab === 'maison'
                      ? {
                          background: `linear-gradient(135deg, ${TEAL}2e, ${TEAL}14)`,
                          color: '#ffffff',
                          boxShadow: `0 0 22px -6px ${TEAL}66`,
                          border: `1px solid ${TEAL}55`,
                        }
                      : { color: 'rgba(255,255,255,0.55)', border: '1px solid transparent' }
                  }
                >
                  <Home className="h-5 w-5 min-[1400px]:h-7 min-[1400px]:w-7" />
                  Maison
                </button>
                <button
                  role="tab"
                  aria-selected={tab === 'admin'}
                  onClick={() => setTab('admin')}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-4 text-[16px] font-bold transition-all duration-300 min-[1400px]:min-h-[64px] min-[1400px]:text-[22px]"
                  style={
                    tab === 'admin'
                      ? {
                          background: 'linear-gradient(135deg, rgba(212,168,83,0.26), rgba(212,168,83,0.12))',
                          color: '#ffffff',
                          boxShadow: '0 0 22px -6px rgba(212,168,83,0.55)',
                          border: '1px solid rgba(212,168,83,0.5)',
                        }
                      : { color: 'rgba(255,255,255,0.55)', border: '1px solid transparent' }
                  }
                >
                  <ShieldCheck className="h-5 w-5 min-[1400px]:h-7 min-[1400px]:w-7" />
                  Admin
                </button>
              </div>

              {tab === 'maison' ? (
                <>
              {/* ═══ MOBILE (<768px) ═══ */}
              <div className="md:hidden">
                {/* Hero météo « Ma Maison » (maquette) */}
                <div
                  className="mb-5 rounded-3xl border border-white/[0.08] p-6 backdrop-blur-xl md:p-7"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(139,92,246,0.28), rgba(34,227,192,0.18))',
                  }}
                >
                  <div className="mb-1.5 flex items-center gap-2.5">
                    <Home className="h-6 w-6" style={{ color: TEAL }} />
                    <span className="text-[17px] font-semibold text-white/85">
                      Bienvenue chez {householdName}
                    </span>
                  </div>
                  {weather ? (
                    <>
                      <p className="text-[clamp(36px,9vw,52px)] font-bold leading-none tracking-[-0.02em] text-white">
                        {weather.temp}°C
                      </p>
                      <p className="mt-2 text-[15px] text-white/70">
                        {weather.condition} · Tout est en ordre
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[clamp(26px,7vw,40px)] font-bold leading-tight text-white">
                      Tout est en ordre
                    </p>
                  )}
                  <p className="mt-2.5 text-[15px] text-white/60">
                    Choisissez une pièce pour l&apos;explorer — {zones.length} zone
                    {zones.length > 1 ? 's' : ''}
                  </p>
                </div>

                {/* WiFi de la maison — mot de passe révélé au clic, copiable */}
                {wifi && <WifiCard accent={TEAL} wifi={wifi} delay={0.08} />}

                {/* Carte « Famille maintenant » (présence unifiée — scans réels) */}
                {family.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1, duration: 0.4 }}
                    className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
                  >
                    <div className="mb-4 flex items-center gap-2">
                      <Users className="h-6 w-6" style={{ color: TEAL }} />
                      <p className="text-[16px] font-semibold text-white/85">
                        Famille maintenant
                      </p>
                      {homeCount > 0 && (
                        <span
                          className="ml-auto rounded-full px-2.5 py-0.5 text-[13px] font-bold"
                          style={{ background: 'rgba(52,211,153,0.22)', color: '#6ee7b7' }}
                        >
                          {homeCount} présent{homeCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-5">
                      {family.map((m) => {
                        const dot = stateColor(m.state);
                        return (
                          <div key={m.id} className="flex flex-col items-center gap-1">
                            <div className="relative">
                              {/* Photo réelle du membre (repli : initiale colorée) */}
                              <MemberAvatar
                                name={m.name}
                                avatarColor={m.avatarColor}
                                avatarUrl={m.avatarUrl}
                                className="h-14 w-14 text-lg"
                                style={{
                                  background: `linear-gradient(140deg, ${m.avatarColor}, ${m.avatarColor}88)`,
                                  boxShadow: `0 0 14px ${m.avatarColor}55`,
                                }}
                              />
                              <span
                                className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2"
                                style={{ background: dot, borderColor: '#0a0712' }}
                              />
                            </div>
                            <p className="mt-0.5 max-w-[86px] truncate text-[14px] font-medium text-white/90">
                              {m.name}
                            </p>
                            <p className="text-[12px]" style={{ color: dot }}>
                              {m.statusText}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {/* Tuiles zones — MOBILE : GRANDES PHOTOS pleine largeur (maquette hôtel :
                    numéro, icône, titre serif et badge « infos » SUR la photo) */}
                <div className="flex flex-col gap-4 md:hidden">
                  {zones.length > 0 ? (
                    sortedZones.map((zone, i) => {
                      const photo = roomPhoto(zone.name);
                      const accent = accentOf(zone);
                      const Icon = ZONE_ICONS[zone.icon.toLowerCase()] || MapPin;
                      return (
                        <motion.div
                          key={zone.id}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.12 + i * 0.06, duration: 0.4 }}
                        >
                          <Link
                            href={`/scan/${zone.qrCode}`}
                            className="group relative block overflow-hidden rounded-[26px] border border-white/[0.1] shadow-xl transition-transform duration-300 active:scale-[0.985]"
                            style={{ touchAction: 'manipulation' }}
                          >
                            <div className="relative h-[200px] w-full">
                              {photo ? (
                                 
                                <img
                                  src={photo}
                                  alt={zone.name}
                                  loading="lazy"
                                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div
                                  className="absolute inset-0 flex items-center justify-center"
                                  style={{ background: `linear-gradient(160deg, ${accent}44, rgba(20,16,32,0.92))` }}
                                >
                                  <Icon className="h-14 w-14" style={{ color: accent }} />
                                </div>
                              )}
                              <div
                                className="absolute inset-0"
                                style={{
                                  background:
                                    'linear-gradient(180deg, rgba(10,7,18,0.10) 0%, rgba(10,7,18,0.30) 45%, rgba(10,7,18,0.92) 100%)',
                                }}
                              />
                              {/* Numéro de la pièce */}
                              <span className="absolute left-4 top-3.5 text-[12px] font-bold tracking-[0.18em] text-white/70">
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              {/* Bandeau bas : icône + titre serif + badge infos */}
                              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <Icon
                                    className="h-7 w-7 shrink-0"
                                    style={{ color: accent, filter: `drop-shadow(0 0 6px ${accent}88)` }}
                                  />
                                  <span
                                    className="truncate text-[21px] font-bold text-white"
                                    style={{
                                      fontFamily: "'Playfair Display', Georgia, serif",
                                      textShadow: '0 1px 12px rgba(0,0,0,0.65)',
                                    }}
                                  >
                                    {zone.name}
                                  </span>
                                </div>
                                <span className="shrink-0 rounded-full border border-white/20 bg-black/50 px-3.5 py-1.5 text-[13px] font-bold text-white backdrop-blur">
                                  {zone.interactionCount} infos
                                </span>
                              </div>
                            </div>
                          </Link>
                        </motion.div>
                      );
                    })
                  ) : (
                    <div className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-8 text-center backdrop-blur-xl">
                      <MapPin className="mx-auto mb-3 h-8 w-8 text-white/25" />
                      <p className="text-[15px] text-white/55">Aucune zone configurée pour le moment</p>
                      <p className="mt-1 text-[13px] text-white/35">
                        Les zones apparaîtront ici dès leur création dans le dashboard
                      </p>
                    </div>
                  )}
                </div>
              </div>

                {/* ═══ TABLETTE + TV (≥768px) : design PORTAIL — rail d'onglets avec
                    images (zones triées : Entrée → Salon → Chambre → Cuisine → Bain…)
                    + panneau « Bienvenue chez … » posé sur la photo de la pièce ═══ */}
                <div className="hidden gap-5 md:flex min-[1400px]:gap-8">
                  {/* Rail des pièces = onglets avec images */}
                  <nav
                    className="flex w-[112px] shrink-0 flex-col gap-3 min-[1400px]:w-[152px]"
                    aria-label="Pièces de la maison"
                  >
                    <p className="px-1 text-[10px] font-bold uppercase tracking-[0.22em] text-white/40 min-[1400px]:text-xs">
                      Pièces
                    </p>
                    {sortedZones.length > 0 ? (
                      sortedZones.map((zone, i) => {
                        const photo = roomPhoto(zone.name);
                        const acc = accentOf(zone);
                        const Icon = ZONE_ICONS[zone.icon.toLowerCase()] || MapPin;
                        const active = i === Math.min(activeIdx, sortedZones.length - 1);
                        return (
                          <Link
                            key={zone.id}
                            href={`/scan/${zone.qrCode}`}
                            onMouseEnter={() => setActiveIdx(i)}
                            onFocus={() => setActiveIdx(i)}
                            className={`group overflow-hidden rounded-2xl border transition-all duration-300 ${
                              active
                                ? 'scale-[1.03]'
                                : 'border-white/[0.08] hover:border-white/[0.2]'
                            }`}
                            style={
                              active
                                ? { borderColor: acc, boxShadow: `0 0 26px ${acc}55` }
                                : undefined
                            }
                          >
                            <div className="relative aspect-square w-full">
                              {photo ? (
                                 
                                <img
                                  src={photo}
                                  alt={zone.name}
                                  loading="lazy"
                                  className="absolute inset-0 h-full w-full object-cover"
                                />
                              ) : (
                                <div
                                  className="absolute inset-0 flex items-center justify-center"
                                  style={{ background: `linear-gradient(150deg, ${acc}40, rgba(20,16,32,0.92))` }}
                                >
                                  <Icon className="h-8 w-8" style={{ color: acc }} />
                                </div>
                              )}
                              <div
                                className="absolute inset-0"
                                style={{
                                  background:
                                    'linear-gradient(180deg, rgba(10,7,18,0.05) 30%, rgba(10,7,18,0.55) 100%)',
                                }}
                              />
                              <span className="absolute left-1.5 top-1 text-[10px] font-bold tracking-[0.14em] text-white/75">
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              {zone.interactionCount > 0 && (
                                <span
                                  className="absolute right-1.5 top-1 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                                  style={{ background: CORAL, boxShadow: `0 0 12px ${CORAL}66` }}
                                >
                                  {zone.interactionCount}
                                </span>
                              )}
                            </div>
                            {/* Nom de la pièce TOUJOURS écrit en entier (2 lignes max) */}
                            <p
                              className="line-clamp-2 min-h-[2.8em] rounded-b-2xl bg-black/45 px-1.5 py-1.5 text-center text-[13px] font-semibold leading-tight text-white backdrop-blur-sm min-[1400px]:text-[16px]"
                              style={{ textShadow: '0 1px 6px rgba(0,0,0,0.8)' }}
                            >
                              {zone.name}
                            </p>
                          </Link>
                        );
                      })
                    ) : (
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
                        <MapPin className="mx-auto mb-2 h-6 w-6 text-white/25" />
                        <p className="text-[13px] text-white/55">Aucune zone</p>
                      </div>
                    )}
                  </nav>

                  {/* Panneau « Bienvenue chez … » (glassmorphism portail) */}
                  <div className="min-w-0 flex-1">
                    <motion.div
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.08, duration: 0.45 }}
                      className="rounded-3xl border border-white/[0.10] p-7 backdrop-blur-xl min-[1400px]:p-9"
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(139,92,246,0.30), rgba(34,227,192,0.16))',
                      }}
                    >
                      <h2
                        className="text-[clamp(30px,4.5vw,52px)] font-bold leading-tight tracking-[-0.02em] text-white"
                        style={{
                          fontFamily: "'Playfair Display', Georgia, serif",
                          textShadow: '0 2px 18px rgba(0,0,0,0.45)',
                        }}
                      >
                        Bienvenue chez {householdName}
                      </h2>
                      <p className="mt-3 text-lg text-white/75 min-[1400px]:text-xl">
                        {weather ? (
                          <>
                            {weather.icon} {weather.temp}°C — {weather.condition} · Tout est en
                            ordre
                          </>
                        ) : (
                          'Tout est en ordre'
                        )}
                      </p>
                      <p className="mt-2 text-sm text-white/55 min-[1400px]:text-base">
                        Touchez une pièce à gauche pour l&apos;explorer — {sortedZones.length} zone
                        {sortedZones.length > 1 ? 's' : ''}
                      </p>
                    </motion.div>

                    <div className="mt-5 grid min-[1400px]:mt-7 min-[1400px]:grid-cols-2">
                      {/* WiFi de la maison — mot de passe révélé au clic */}
                      <div>{wifi && <WifiCard accent={TEAL} wifi={wifi} delay={0.14} />}</div>

                      {/* Famille maintenant (présence unifiée — scans réels) */}
                      {family.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.18, duration: 0.4 }}
                          className="rounded-3xl border border-white/[0.08] bg-white/[0.05] p-5 backdrop-blur-xl min-[1400px]:p-6"
                        >
                          <div className="mb-4 flex items-center gap-2">
                            <Users className="h-6 w-6" style={{ color: TEAL }} />
                            <p className="text-[16px] font-semibold text-white/85">
                              Famille maintenant
                            </p>
                            {homeCount > 0 && (
                              <span
                                className="ml-auto rounded-full px-2.5 py-0.5 text-[13px] font-bold"
                                style={{ background: 'rgba(52,211,153,0.22)', color: '#6ee7b7' }}
                              >
                                {homeCount} présent{homeCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-5">
                            {family.map((m) => {
                              const dot = stateColor(m.state);
                              return (
                                <div key={m.id} className="flex flex-col items-center gap-1">
                                  <div className="relative">
                                    {/* Photo réelle du membre (repli : initiale colorée) */}
                                    <MemberAvatar
                                      name={m.name}
                                      avatarColor={m.avatarColor}
                                      avatarUrl={m.avatarUrl}
                                      className="h-14 w-14 text-lg"
                                      style={{
                                        background: `linear-gradient(140deg, ${m.avatarColor}, ${m.avatarColor}88)`,
                                        boxShadow: `0 0 14px ${m.avatarColor}55`,
                                      }}
                                    />
                                    <span
                                      className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2"
                                      style={{ background: dot, borderColor: '#0a0712' }}
                                    />
                                  </div>
                                  <p className="mt-0.5 max-w-[86px] truncate text-[14px] font-medium text-white/90">
                                    {m.name}
                                  </p>
                                  <p className="text-[12px]" style={{ color: dot }}>
                                    {m.statusText}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </div>

                    <p className="mt-6 text-sm text-white/35 min-[1400px]:text-base">
                      Utilisez les flèches ← → de la télécommande pour naviguer, OK pour ouvrir
                      une pièce
                    </p>
                  </div>
                </div>
                </>
              ) : (
                /* Onglet ADMIN — modification du système par téléphone (protégé) */
                <AdminTabContent
                  onBack={() => setTab('maison')}
                  onDataChanged={retryMaison}
                  householdName={householdName}
                />
              )}

              {/* Footer */}
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.5 }}
                className="mt-7 text-center text-xs text-white/35 min-[1400px]:text-sm"
              >
                QRdomotik — Votre maison intelligente · Bienvenue chez {householdName}
              </motion.p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ─── Musique de fond douce (ducking pendant la voix) ─── */}
      <SoundBed />

      {/* ─── Orbe vocal Maellis (production : STT → /api/scan-voice) — onglet MAISON uniquement ─── */}
      {state.status === 'success' && zones.length > 0 && tab === 'maison' && (
        <>
          <VoiceMuteButton position="fixed" />
          <ScanVoiceAssistant slug={voiceSlug} householdName={householdName} />
        </>
      )}
    </div>
  );
}
