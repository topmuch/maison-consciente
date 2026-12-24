'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import {
  Mail, Lock, User, Eye, EyeOff, ArrowLeft,
  QrCode, ShieldCheck, Zap, Headphones, Star, ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

/* ═══════════════════════════════════════════════════════
   MAELLIS — Page d'authentification professionnelle
   Design split-screen : panneau infos à gauche, formulaire à droite.
   Deux variantes séparées :
     • variant="client" → /connexion         (foyers, onglets Connexion/Inscription)
     • variant="admin"  → /connexion/admin   (superadmin, connexion seule + contrôle de rôle)
   ═══════════════════════════════════════════════════════ */

type AuthVariant = 'client' | 'admin';

/* ─── Animation Variants ─── */
const cardVariants = {
  hidden: { opacity: 0, y: 24, scale: 0.98 },
  visible: {
    opacity: 1, y: 0, scale: 1,
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
};

const formVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? 36 : -36, filter: 'blur(4px)' }),
  center: {
    opacity: 1, x: 0, filter: 'blur(0px)',
    transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? -36 : 36, filter: 'blur(4px)', transition: { duration: 0.24 } }),
};

const staggerParent = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.1 } },
};

const staggerChild = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } },
};

/* ─── Violet Spinner ─── */
function VioletSpinner() {
  return (
    <span className="relative flex items-center justify-center w-5 h-5">
      <span className="absolute inset-0 rounded-full border-2 border-violet-200/60" />
      <span className="absolute inset-0 rounded-full border-2 border-transparent border-t-white animate-spin" />
    </span>
  );
}

/* ─── Illustration QR maison (rappel du landing premium) ─── */
function QrHouseArt() {
  return (
    <div className="relative w-full max-w-[300px] aspect-[220/190]" aria-hidden="true">
      {/* Halos décoratifs */}
      <div className="absolute -top-10 -left-10 w-44 h-44 rounded-full bg-[#22E3C0]/15 blur-3xl" />
      <div className="absolute -bottom-8 -right-8 w-52 h-52 rounded-full bg-white/10 blur-3xl" />
      <svg width="100%" viewBox="0 0 220 190" fill="none" className="relative drop-shadow-2xl">
        <rect x="6" y="6" width="208" height="178" rx="28" fill="rgba(255,255,255,.09)" stroke="rgba(255,255,255,.28)" strokeWidth="2" />
        <path d="M60 84h34v34H60zM126 84h34v34h-34zM60 126h34v34H60zM128 128h14v14h-14zM148 128h8v14h-8zM128 148h30v6h-30z" fill="rgba(255,255,255,.92)" />
        <path d="M98 60l52 40M98 60v14M150 100v-14" stroke="rgba(255,255,255,.6)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="98" cy="60" r="10" fill="#22E3C0" />
        <circle cx="150" cy="100" r="7" fill="#F59E0B" />
      </svg>
    </div>
  );
}

/* ─── Panneau gauche : informations produit (client) ─── */
function ClientInfoPanel() {
  const features = [
    { icon: QrCode, title: 'QR codes élégants', text: 'Chaque pièce devient connectée — un simple scan depuis votre téléphone.' },
    { icon: Zap, title: '0 € de hardware', text: 'Pas de travaux, pas d\u2019installation. Vos smartphones suffisent.' },
    { icon: ShieldCheck, title: 'Données chiffrées', text: 'Vos informations de foyer restent privées et sécurisées.' },
    { icon: Headphones, title: 'Support 24/7', text: 'Une équipe à votre écoute — Made in Senegal, pensé pour chez vous.' },
  ];
  return (
    <>
      <motion.div variants={staggerParent} initial="hidden" animate="visible" className="relative z-10">
        <span className="inline-flex items-center rounded-2xl bg-white px-5 py-3.5 shadow-xl shadow-black/25">
          <img src="/landing/qrdomotik-logo.png" alt="QRdomotik" className="h-14 w-auto" />
        </span>
      </motion.div>

      <motion.div variants={staggerParent} initial="hidden" animate="visible" className="relative z-10 mt-auto">
        <motion.h2 variants={staggerChild} className="text-3xl xl:text-4xl font-bold leading-tight tracking-tight">
          Votre maison devient intelligente.
          <br />
          <span className="text-[#22E3C0]">D&apos;un simple scan.</span>
        </motion.h2>

        <motion.p variants={staggerChild} className="mt-4 text-sm leading-relaxed text-white/75 max-w-md">
          L&apos;Habitation Intelligente — QR codes, SmartShop, détection famille et journaux du ménage,
          réunis dans un tableau de bord d&apos;exception.
        </motion.p>

        <motion.ul variants={staggerParent} initial="hidden" animate="visible" className="mt-8 space-y-5">
          {features.map((f) => (
            <motion.li key={f.title} variants={staggerChild} className="flex items-start gap-3.5">
              <span className="mt-0.5 inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex-none">
                <f.icon className="w-4 h-4 text-[#22E3C0]" strokeWidth={1.8} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{f.title}</span>
                <span className="block text-[13px] leading-relaxed text-white/65 max-w-sm">{f.text}</span>
              </span>
            </motion.li>
          ))}
        </motion.ul>
      </motion.div>

      <motion.div variants={staggerChild} initial="hidden" animate="visible" className="relative z-10 space-y-4">
        <figure className="border-l-2 border-[#22E3C0]/60 pl-4">
          <blockquote className="text-[15px] font-medium leading-relaxed text-white/90">
            « Maellis a transformé notre quotidien. C&apos;est simple, élégant et efficace. »
          </blockquote>
          <figcaption className="mt-2 text-xs text-white/60">— Aminata Diop, Dakar</figcaption>
        </figure>
        <div className="flex items-center gap-2 text-xs text-white/70">
          <span className="flex items-center gap-0.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
            ))}
          </span>
          <span>500+ familles nous font confiance</span>
        </div>
        <p className="text-[11px] text-white/45 tracking-wide">© 2025 Maellis — Tous droits réservés</p>
      </motion.div>
    </>
  );
}

/* ─── Panneau gauche : informations administration (superadmin) ─── */
function AdminInfoPanel() {
  const points = [
    { icon: ShieldCheck, title: 'Accès strictement réservé', text: 'Comptes super-administrateurs uniquement — chaque connexion est journalisée.' },
    { icon: QrCode, title: 'Supervision des foyers', text: 'Utilisateurs, zones QR, journaux d\u2019audit et santé de la plateforme.' },
    { icon: Zap, title: 'Intervention rapide', text: 'Diagnostic, support et maintenance sans quitter la console.' },
  ];
  return (
    <>
      <motion.div variants={staggerParent} initial="hidden" animate="visible" className="relative z-10 flex items-center gap-3">
        <span className="inline-flex items-center rounded-2xl bg-white px-4 py-3 shadow-xl shadow-black/25">
          <img src="/landing/qrdomotik-logo.png" alt="QRdomotik" className="h-12 w-auto" />
        </span>
        <span className="inline-flex items-center rounded-full border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F59E0B]">
          Administration
        </span>
      </motion.div>

      <motion.div variants={staggerParent} initial="hidden" animate="visible" className="relative z-10 mt-auto">
        <motion.h2 variants={staggerChild} className="text-3xl xl:text-4xl font-bold leading-tight tracking-tight">
          Espace Super
          <span className="text-[#F59E0B]">-Administration</span>
        </motion.h2>
        <motion.p variants={staggerChild} className="mt-4 text-sm leading-relaxed text-white/75 max-w-md">
          Console réservée à l&apos;équipe Maellis. Authentification renforcée, accès contrôlé par rôle.
        </motion.p>
        <motion.ul variants={staggerParent} initial="hidden" animate="visible" className="mt-8 space-y-5">
          {points.map((f) => (
            <motion.li key={f.title} variants={staggerChild} className="flex items-start gap-3.5">
              <span className="mt-0.5 inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex-none">
                <f.icon className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.8} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{f.title}</span>
                <span className="block text-[13px] leading-relaxed text-white/65 max-w-sm">{f.text}</span>
              </span>
            </motion.li>
          ))}
        </motion.ul>
      </motion.div>

      <motion.div variants={staggerChild} initial="hidden" animate="visible" className="relative z-10">
        <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs text-white/70">
          <ShieldAlert className="w-4 h-4 text-[#F59E0B] flex-none" />
          Toute tentative d&apos;accès non autorisée est enregistrée (IP, horodatage).
        </div>
        <p className="mt-4 text-[11px] text-white/45 tracking-wide">© 2025 Maellis — Console interne</p>
      </motion.div>
    </>
  );
}

/* Destination après connexion : ?next=/… (QR SmartShop, liens profonds).
   Seuls les chemins internes absolus sont acceptés — jamais un domaine externe.
   fallback : « /dashboard » côté client, « /admin » côté connexion superadmin
   (les deux espaces sont strictement séparés). */
function safeNextUrl(sessionId: string, fallback = '/dashboard'): string {
  if (typeof window === 'undefined') return `${fallback}?s=${sessionId}`;
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//')) return `${fallback}?s=${sessionId}`;
  return next.startsWith('/dashboard') ? `${next}${next.includes('?') ? '&' : '?'}s=${sessionId}` : next;
}

/* Formules proposées à l'inscription (v20.0) — enregistrées sur le foyer
   à la création et synchronisées avec la gestion des abonnements du
   Super Admin (même source : Household.subscriptionPlan). */
const REG_PLANS = [
  { id: 'free', name: 'Gratuit', price: '0 € — découverte' },
  { id: 'starter', name: 'Starter', price: '19 € / mois' },
  { id: 'comfort', name: 'Confort', price: '49 € / mois' },
  { id: 'prestige', name: 'Prestige', price: '99 € / mois' },
] as const;

/* ─── Main Auth Page ─── */
export function AuthPage({
  onBack,
  prefillType,
  onRegisterSuccess,
  variant = 'client',
}: {
  onBack?: () => void;
  prefillType?: 'home' | null;
  onRegisterSuccess?: (householdType: string) => void;
  variant?: AuthVariant;
} = {}) {
  const isAdmin = variant === 'admin';

  const [activeTab, setActiveTab] = useState<'login' | 'register' | null>(prefillType ? 'register' : null);
  const [direction, setDirection] = useState(0);

  // Visibility toggles
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Loading state
  const [isLoading, setIsLoading] = useState(false);

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPlan, setRegPlan] = useState('free');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  const handleTabChange = (value: string) => {
    if (value === activeTab) return;
    setDirection(value === 'register' ? 1 : -1);
    setActiveTab(value as 'login' | 'register');
  };

  useEffect(() => {
    if (prefillType && activeTab === null) {
      setActiveTab('register');
    }
  }, [prefillType, activeTab]);

  const effectiveTab = activeTab || 'login';

  /* ─── Validation helpers ─── */
  const validateEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const validateLogin = () => {
    if (!loginEmail.trim()) { toast.error('Veuillez saisir votre adresse e-mail'); return false; }
    if (!validateEmail(loginEmail)) { toast.error('Adresse e-mail invalide'); return false; }
    if (!loginPassword) { toast.error('Veuillez saisir votre mot de passe'); return false; }
    return true;
  };

  const validateRegister = () => {
    if (!regName.trim() || regName.trim().length < 2) { toast.error('Le nom doit contenir au moins 2 caractères'); return false; }
    if (!regEmail.trim()) { toast.error('Veuillez saisir votre adresse e-mail'); return false; }
    if (!validateEmail(regEmail)) { toast.error('Adresse e-mail invalide'); return false; }
    if (!regPassword || regPassword.length < 8) { toast.error('Le mot de passe doit contenir au moins 8 caractères'); return false; }
    if (regPassword !== regConfirmPassword) { toast.error('Les mots de passe ne correspondent pas'); return false; }
    return true;
  };

  /* ─── Session persistence: 3-layer fallback (cookie serveur + cookie JS + localStorage) ─── */
  const persistSession = (sessionId: string) => {
    document.cookie = `mc-session=${sessionId}; path=/; SameSite=Lax; max-age=${30 * 24 * 60 * 60}`;
    try { localStorage.setItem('mc-session', sessionId); } catch {}
  };

  /* Invalide proprement la session si le rôle ne correspond pas (page admin) */
  const discardSession = async () => {
    document.cookie = 'mc-session=; path=/; SameSite=Lax; max-age=0';
    try { localStorage.removeItem('mc-session'); } catch {}
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
  };

  /* ─── API Handlers ─── */
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateLogin()) return;

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Erreur de connexion');
        return;
      }

      // ── Page superadmin : refuse tout compte qui n'a pas le rôle superadmin ──
      if (isAdmin && data.user?.role !== 'superadmin') {
        await discardSession();
        toast.error("Ce compte n'est pas un compte super-administrateur.", {
          description: 'Utilisez la connexion client classique.',
        });
        return;
      }

      if (data.sessionId) persistSession(data.sessionId);

      toast.success(isAdmin ? 'Console administrateur — bienvenue !' : 'Bienvenue !');
      setTimeout(() => {
        // Séparation des espaces : le superadmin arrive sur sa console /admin,
        // jamais dans le dashboard client.
        window.location.href = safeNextUrl(data.sessionId, isAdmin ? '/admin' : '/dashboard');
      }, 300);
      return;
    } catch (err) {
      console.error('[LOGIN] Fetch error:', err);
      toast.error('Erreur de connexion au serveur');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateRegister()) return;

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: regName.trim(),
          email: regEmail.trim(),
          password: regPassword,
          // Formule choisie pendant l'inscription (v20.0) — enregistrée
          // automatiquement sur le foyer côté serveur
          subscriptionPlan: regPlan,
          // Foyer particulier uniquement
          householdType: 'home' as const,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Erreur lors de l'inscription");
        return;
      }

      if (data.sessionId) persistSession(data.sessionId);

      toast.success('Compte créé avec succès !');
      onRegisterSuccess?.('home');
      setTimeout(() => {
        window.location.href = safeNextUrl(data.sessionId);
      }, 300);
      return;
    } catch (err) {
      console.error('[REGISTER] Fetch error:', err);
      toast.error('Erreur de connexion au serveur');
    } finally {
      setIsLoading(false);
    }
  };

  const inputCls =
    'h-11 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground/60 focus:border-violet-600 focus:ring-violet-600/20 transition-all duration-300';
  const focusIcon = 'group-focus-within:text-violet-600';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-background">
      {/* ═══════════ GAUCHE · Panneau d'informations (desktop) ═══════════ */}
      <aside
        className={`relative hidden lg:flex lg:w-[46%] xl:w-[44%] flex-col gap-10 overflow-hidden p-10 xl:p-14 text-white ${
          isAdmin
            ? 'bg-gradient-to-br from-[#1E0B3C] via-[#2E1065] to-[#4C1D95]'
            : 'bg-gradient-to-br from-[#2E1065] via-[#4C1D95] to-[#6B46C1]'
        }`}
      >
        {/* Orbes décoratifs */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -top-32 -right-32 w-[420px] h-[420px] rounded-full bg-[#22E3C0]/10 blur-[110px]" />
          <div className="absolute -bottom-40 -left-24 w-[480px] h-[480px] rounded-full bg-[#F59E0B]/10 blur-[130px]" />
          <div className="absolute top-1/2 left-1/3 w-[300px] h-[300px] rounded-full bg-white/5 blur-[100px]" />
        </div>

        {isAdmin ? <AdminInfoPanel /> : <ClientInfoPanel />}

        {/* Filigrane QR posé en bas à droite du panneau (jamais sous le texte) */}
        <div className="pointer-events-none absolute -bottom-6 -right-6 hidden xl:block opacity-25 w-[240px]">
          <QrHouseArt />
        </div>
      </aside>

      {/* ═══════════ BANDEAU MARQUE (mobile) ═══════════ */}
      <div
        className={`lg:hidden relative overflow-hidden px-6 pt-8 pb-10 text-white ${
          isAdmin
            ? 'bg-gradient-to-br from-[#1E0B3C] via-[#2E1065] to-[#4C1D95]'
            : 'bg-gradient-to-br from-[#2E1065] via-[#4C1D95] to-[#6B46C1]'
        }`}
      >
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#22E3C0]/10 blur-3xl" />
        </div>
        <div className="relative z-10 flex items-center gap-3">
          <span className="inline-flex items-center rounded-xl bg-white px-3 py-2 shadow-lg">
            <img src="/landing/qrdomotik-logo.png" alt="QRdomotik" className="h-9 w-auto" />
          </span>
          {isAdmin && (
            <span className="ml-auto inline-flex items-center rounded-full border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F59E0B]">
              Administration
            </span>
          )}
        </div>
        <h2 className="relative z-10 mt-6 text-2xl font-bold leading-snug">
          {isAdmin ? (
            <>Espace Super<span className="text-[#F59E0B]">-Administration</span></>
          ) : (
            <>Votre maison devient intelligente.<br /><span className="text-[#22E3C0]">D&apos;un simple scan.</span></>
          )}
        </h2>
        {!isAdmin && (
          <p className="relative z-10 mt-2 text-[13px] text-white/70">L&apos;Habitation Intelligente — simple, élégante, sécurisée.</p>
        )}
      </div>

      {/* ═══════════ DROITE · Formulaire de connexion ═══════════ */}
      <main className="relative flex-1 flex items-center justify-center p-6 pt-20 sm:p-10 sm:pt-24 lg:p-14">
        {/* Retour */}
        {onBack && (
          <Link
            href={isAdmin ? '/connexion' : '/'}
            onClick={(e) => { e.preventDefault(); onBack(); }}
            className="absolute top-6 left-6 z-20 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors duration-200"
          >
            <ArrowLeft className="w-4 h-4" />
            {isAdmin ? 'Espace client' : 'Retour'}
          </Link>
        )}

        <motion.div variants={cardVariants} initial="hidden" animate="visible" className="w-full max-w-[460px]">
          {/* Titre de la zone formulaire */}
          <div className="mb-8">
            <img src="/landing/qrdomotik-logo.png" alt="QRdomotik" className="h-14 w-auto mb-5" />
            {isAdmin && (
              <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-semibold text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                <ShieldAlert className="w-3.5 h-3.5" />
                Accès restreint — superadministrateurs
              </span>
            )}
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              {isAdmin ? 'Console administrateur' : effectiveTab === 'register' ? 'Créer votre compte' : 'Bon retour parmi nous'}
            </h1>
            <p className="text-sm text-muted-foreground mt-2.5 leading-relaxed">
              {isAdmin
                ? 'Connectez-vous avec vos identifiants internes Maellis.'
                : effectiveTab === 'register'
                  ? 'Quelques secondes suffisent pour connecter votre foyer.'
                  : 'Connectez-vous pour accéder à votre maison intelligente.'}
            </p>
          </div>

          <Card className="w-full bg-background/80 backdrop-blur-md border border-border rounded-2xl overflow-hidden shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardContent className="p-6 pt-5 space-y-5">
              {/* ── Onglets (uniquement côté client) ── */}
              {!isAdmin && (
                <Tabs value={effectiveTab} onValueChange={handleTabChange} className="w-full">
                  <TabsList className="relative w-full grid grid-cols-2 h-11 rounded-xl p-1 bg-muted">
                    <TabsTrigger
                      value="login"
                      className="relative z-10 text-sm font-medium transition-colors duration-200 data-[state=active]:text-foreground data-[state=active]:bg-background data-[state=active]:shadow-sm data-[state=inactive]:text-muted-foreground rounded-lg cursor-pointer"
                    >
                      Connexion
                    </TabsTrigger>
                    <TabsTrigger
                      value="register"
                      className="relative z-10 text-sm font-medium transition-colors duration-200 data-[state=active]:text-foreground data-[state=active]:bg-background data-[state=active]:shadow-sm data-[state=inactive]:text-muted-foreground rounded-lg cursor-pointer"
                    >
                      Inscription
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              )}

              {/* ── Avertissement (page admin : connexion seule) ── */}
              {isAdmin && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50 px-4 py-3 text-[13px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                  <ShieldAlert className="w-4 h-4 mt-0.5 flex-none" />
                  <span>
                    Aucune inscription ici. Les comptes super-administrateurs sont créés en interne.
                  </span>
                </div>
              )}

              {/* ── Formulaires animés ── */}
              <AnimatePresence mode="wait" custom={direction}>
                {effectiveTab === 'login' ? (
                  <motion.form
                    key="login-form"
                    custom={direction}
                    variants={formVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    onSubmit={handleLogin}
                    className="space-y-4"
                  >
                    {/* Email */}
                    <div className="space-y-1.5">
                      <Label htmlFor="login-email" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Adresse e-mail
                      </Label>
                      <div className="relative group">
                        <Mail className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground transition-colors ${focusIcon}`} />
                        <Input
                          id="login-email"
                          type="email"
                          placeholder={isAdmin ? 'admin@maison-consciente.com' : 'vous@exemple.com'}
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          disabled={isLoading}
                          autoComplete="email"
                          className={`pl-10 ${inputCls}`}
                        />
                      </div>
                    </div>

                    {/* Password */}
                    <div className="space-y-1.5">
                      <Label htmlFor="login-password" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Mot de passe
                      </Label>
                      <div className="relative group">
                        <Lock className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground transition-colors ${focusIcon}`} />
                        <Input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          disabled={isLoading}
                          autoComplete={isAdmin ? 'off' : 'current-password'}
                          className={`pl-10 pr-10 ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-violet-600 transition-colors duration-200"
                          aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Submit */}
                    <motion.div whileTap={{ scale: 0.98 }} className="pt-1">
                      <Button
                        type="submit"
                        disabled={isLoading}
                        className={`w-full h-11 rounded-xl font-semibold text-sm tracking-wide border-0 text-white ${
                          isAdmin
                            ? 'bg-gradient-to-r from-[#2E1065] to-[#6B46C1] shadow-md shadow-violet-900/25 hover:shadow-lg hover:shadow-violet-900/30 hover:opacity-95'
                            : 'bg-[#6B46C1] hover:bg-[#5B3AA6] shadow-md shadow-violet-600/20 hover:shadow-lg hover:shadow-violet-600/30'
                        } disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300`}
                      >
                        {isLoading ? (
                          <span className="flex items-center justify-center gap-2.5">
                            <VioletSpinner />
                            Connexion…
                          </span>
                        ) : isAdmin ? (
                          'Accéder à la console'
                        ) : (
                          'Se connecter'
                        )}
                      </Button>
                    </motion.div>
                  </motion.form>
                ) : (
                  <motion.form
                    key="register-form"
                    custom={direction}
                    variants={formVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    onSubmit={handleRegister}
                    className="space-y-4"
                  >
                    {/* Name */}
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-name" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Nom complet
                      </Label>
                      <div className="relative group">
                        <User className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground transition-colors ${focusIcon}`} />
                        <Input
                          id="reg-name"
                          type="text"
                          placeholder="Jean Dupont"
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          disabled={isLoading}
                          autoComplete="name"
                          className={`pl-10 ${inputCls}`}
                        />
                      </div>
                    </div>

                    {/* Email */}
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-email" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Adresse e-mail
                      </Label>
                      <div className="relative group">
                        <Mail className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground transition-colors ${focusIcon}`} />
                        <Input
                          id="reg-email"
                          type="email"
                          placeholder="vous@exemple.com"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          disabled={isLoading}
                          autoComplete="email"
                          className={`pl-10 ${inputCls}`}
                        />
                      </div>
                    </div>

                    {/* Password */}
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-password" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Mot de passe
                      </Label>
                      <div className="relative group">
                        <Lock className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground transition-colors ${focusIcon}`} />
                        <Input
                          id="reg-password"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Min. 8 caractères"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          disabled={isLoading}
                          autoComplete="new-password"
                          className={`pl-10 pr-10 ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-violet-600 transition-colors duration-200"
                          aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Confirm Password */}
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-confirm" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Confirmer le mot de passe
                      </Label>
                      <div className="relative group">
                        <Lock className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground transition-colors ${focusIcon}`} />
                        <Input
                          id="reg-confirm"
                          type={showConfirmPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          disabled={isLoading}
                          autoComplete="new-password"
                          className={`pl-10 pr-10 ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-violet-600 transition-colors duration-200"
                          aria-label={showConfirmPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Formule d'abonnement (v20.0) — choisie à l'inscription,
                        enregistrée automatiquement sur le foyer */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Formule d&apos;abonnement
                      </Label>
                      <div className="grid grid-cols-2 gap-2">
                        {REG_PLANS.map((p) => {
                          const selected = regPlan === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setRegPlan(p.id)}
                              disabled={isLoading}
                              aria-pressed={selected}
                              className={`rounded-xl border px-3 py-2.5 text-left transition-all duration-200 ${
                                selected
                                  ? 'border-[#6B46C1] bg-[#6B46C1]/10 shadow-sm shadow-violet-600/10'
                                  : 'border-border bg-background/40 hover:border-[#6B46C1]/50'
                              }`}
                            >
                              <span className={`block text-sm font-semibold ${selected ? 'text-[#6B46C1]' : 'text-foreground'}`}>
                                {p.name}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">{p.price}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-muted-foreground/80">
                        La formule choisie est enregistrée sur votre foyer dès la création du compte.
                      </p>
                    </div>

                    {/* Submit */}
                    <motion.div whileTap={{ scale: 0.98 }} className="pt-1">
                      <Button
                        type="submit"
                        disabled={isLoading}
                        className="w-full h-11 rounded-xl bg-[#6B46C1] hover:bg-[#5B3AA6] text-white font-semibold text-sm tracking-wide border-0 shadow-md shadow-violet-600/20 hover:shadow-lg hover:shadow-violet-600/30 disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300"
                      >
                        {isLoading ? (
                          <span className="flex items-center justify-center gap-2.5">
                            <VioletSpinner />
                            Inscription…
                          </span>
                        ) : (
                          'Créer un compte'
                        )}
                      </Button>
                    </motion.div>
                  </motion.form>
                )}
              </AnimatePresence>
            </CardContent>
          </Card>

          {/* ─── Séparation des espaces : client ↔ superadmin ─── */}
          <div className="mt-7 flex items-center justify-center">
            <Link
              href={isAdmin ? '/connexion' : '/connexion/admin'}
              className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-violet-600 transition-colors duration-200"
            >
              {isAdmin ? (
                <>
                  <User className="w-3.5 h-3.5" />
                  Vous êtes un foyer ? Connexion client
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Vous êtes administrateur ? Espace super-admin
                </>
              )}
            </Link>
          </div>

          {/* ─── Pied de page ─── */}
          <p className="mt-8 text-center text-xs text-muted-foreground tracking-wide">
            © 2025 Maellis — Tous droits réservés
          </p>
        </motion.div>
      </main>
    </div>
  );
}
