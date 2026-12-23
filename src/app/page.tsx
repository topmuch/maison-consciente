'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Sparkles,
  ArrowRight,
  Shield,
  Brain,
  MessageSquare,
  BarChart3,
  Home,
  ChevronRight,
  Star,
  Check,
  PhoneCall,
  Clock,
  Globe,
  Users,
  DollarSign,
  Zap,
  ScanLine,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { SiteNavbar } from '@/components/layout/SiteNavbar';
import { SiteFooter } from '@/components/layout/SiteFooter';

/* ── Noise texture SVG data URI ── */
const NOISE_TEXTURE = `url("data:image/svg+xml,%3Csvg viewBox='0 0 512 512' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.035'/%3E%3C/svg%3E")`;

/* ── Grid pattern background ── */
const GRID_BG = `linear-gradient(to right, rgba(180,131,70,0.04) 1px, transparent 1px),
                 linear-gradient(to bottom, rgba(180,131,70,0.04) 1px, transparent 1px)`;

/* ── Animation helpers ── */
const easeOut = [0.22, 1, 0.36, 1] as [number, number, number, number];

const fadeUp = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0, transition: { duration: 0.6, ease: easeOut } },
  viewport: { once: true, amount: 0.2 },
};

const stagger = {
  initial: { opacity: 0 },
  whileInView: { opacity: 1, transition: { staggerChildren: 0.1 } },
  viewport: { once: true, amount: 0.2 },
};

const staggerItem = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0, transition: { duration: 0.5, ease: easeOut } },
};

/* ═══ HERO ═══ */

function Hero() {
  return (
    <section className="relative overflow-hidden pt-28 sm:pt-36 pb-16 sm:pb-24">
      {/* Dramatic multi-layer gradient background */}
      <div className="absolute inset-0 bg-gradient-to-br from-amber-50 via-orange-50/60 to-background dark:from-amber-950/30 dark:via-amber-900/15 dark:to-background" />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />

      {/* Subtle grid pattern overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: GRID_BG,
          backgroundSize: '64px 64px',
          maskImage: 'linear-gradient(to bottom, black 30%, transparent 90%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 30%, transparent 90%)',
        }}
      />

      {/* Noise/grain texture overlay */}
      <div
        className="absolute inset-0 pointer-events-none mix-blend-overlay dark:mix-blend-soft-light"
        style={{
          backgroundImage: NOISE_TEXTURE,
          backgroundRepeat: 'repeat',
          backgroundSize: '256px 256px',
          opacity: 0.6,
        }}
      />

      {/* Background orbs — warm & dramatic */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-amber-200/25 dark:bg-amber-500/10 rounded-full blur-[160px] pointer-events-none" />
      <div className="absolute top-20 right-0 w-[400px] h-[400px] bg-yellow-200/15 dark:bg-yellow-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[300px] bg-rose-200/10 dark:bg-rose-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-[300px] h-[300px] bg-orange-200/10 dark:bg-orange-500/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: easeOut }}
          className="text-center max-w-3xl mx-auto"
        >
          {/* Badge pill */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2 }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100/80 dark:bg-amber-900/40 border border-amber-200/60 dark:border-amber-700/40 mb-6"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 tracking-wide">
              Conciergerie IA pour particuliers
            </span>
          </motion.div>

          {/* Title */}
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-foreground mb-6 leading-tight">
            Votre maison,{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500">
              intelligente
            </span>{' '}
            et connectée
          </h1>

          {/* Subtitle */}
          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto mb-10 leading-relaxed">
            Maellis transforme votre maison en assistant intelligent. Réponse vocale IA,
            sécurité, organisation familiale, et bien plus — tout depuis une tablette ou un QR code.
          </p>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/demo">
              <Button size="lg" className="bg-amber-500 hover:bg-amber-600 text-white font-semibold px-8 h-12 shadow-lg shadow-amber-500/25 hover:shadow-xl hover:shadow-amber-500/30 text-base transition-all duration-300">
                Découvrir la démo
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </Link>
            <Link href="/pricing">
              <Button variant="outline" size="lg" className="border-border text-muted-foreground hover:bg-muted h-12 px-8 text-base">
                Voir les tarifs
              </Button>
            </Link>
          </div>

          {/* Trust badges */}
          <motion.div
            variants={stagger}
            initial="initial"
            animate="animate"
            className="flex flex-wrap items-center justify-center gap-6 mt-12"
          >
            {[
              { icon: Brain, label: 'IA Gemini 2.0' },
              { icon: Globe, label: '7 langues auto' },
              { icon: Shield, label: 'Données chiffrées' },
              { icon: DollarSign, label: "Dès 0€/mois" },
            ].map((item) => (
              <motion.div key={item.label} variants={staggerItem} className="flex items-center gap-2 text-sm text-muted-foreground">
                <item.icon className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>{item.label}</span>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ POUR LES PARTICULIERS ═══ */

function ParticulierSection() {
  return (
    <section className="py-16 sm:py-24 bg-muted/50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeUp} className="text-center mb-12">
          <Badge variant="outline" className="border-amber-200 dark:border-amber-700 text-amber-600 dark:text-amber-400 mb-4 bg-background">
            <Star className="w-3 h-3 mr-1" /> Une expérience, toute la famille
          </Badge>
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
            Pensé pour votre maison
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Santé, recettes, courses, sécurité et moments en famille : un seul assistant pour tout le quotidien.
          </p>
        </motion.div>

        <motion.div variants={stagger} initial="initial" whileInView="animate" viewport={{ once: true, amount: 0.15 }}
          className="max-w-xl mx-auto">
          {/* Particulier Card */}
          <motion.div variants={staggerItem}>
            <Link href="/demo" className="group block">
              <Card className="relative overflow-hidden border-border bg-card hover:border-amber-300 dark:hover:border-amber-600 transition-all duration-500 hover:shadow-xl hover:shadow-amber-500/5 hover:-translate-y-1 h-full py-0">
                <div className="absolute inset-0 bg-gradient-to-br from-amber-500/0 via-transparent to-amber-500/0 group-hover:from-amber-500/5 group-hover:to-amber-500/5 transition-all duration-500 pointer-events-none rounded-lg" />
                <div className="relative p-8 sm:p-10">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center mb-6 group-hover:scale-110 group-hover:shadow-md group-hover:shadow-amber-500/10 transition-all duration-500">
                    <Home className="w-7 h-7 text-amber-500 dark:text-amber-400" />
                  </div>
                  <h3 className="text-2xl font-bold text-foreground mb-3">Maison Particulière</h3>
                  <p className="text-muted-foreground mb-6 leading-relaxed">
                    Tablette connectée pour toute la famille : santé, recettes, courses, coffre-fort,
                    mur familial et suggestions contextuelles.
                  </p>
                  <div className="flex flex-wrap gap-2 mb-6">
                    {['Santé', 'Recettes', 'Courses', 'Coffre-fort', 'Voix IA'].map((tag) => (
                      <span key={tag} className="px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 text-xs font-medium border border-amber-100 dark:border-amber-800/40 group-hover:border-amber-200 dark:group-hover:border-amber-700 transition-colors duration-300">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-500 dark:text-amber-400 group-hover:gap-3 transition-all duration-300">
                    <span>Essayer la démo</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              </Card>
            </Link>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ FEATURES GRID ═══ */

function Features() {
  const features = [
    {
      icon: Brain,
      title: 'IA Gemini 2.0 Flash-Lite',
      desc: 'Réponse vocale ultra-rapide, analyse de sentiment et suggestions contextuelles en temps réel.',
      color: 'bg-amber-50 dark:bg-amber-900/30 text-amber-500',
    },
    {
      icon: PhoneCall,
      title: 'Appels IA automatiques',
      desc: 'Appel IA aux secours, rappels importants et alertes automatiques via Retell AI.',
      color: 'bg-rose-50 dark:bg-rose-900/30 text-rose-500',
    },
    {
      icon: Globe,
      title: 'Assistant multilingue',
      desc: 'Maellis comprend et répond dans 7 langues et adapte automatiquement sa voix.',
      color: 'bg-orange-50 dark:bg-orange-900/30 text-orange-500',
    },
    {
      icon: Shield,
      title: 'Sécurité & Chiffrement',
      desc: 'Clés API chiffrées AES-256, coffre-fort numérique et authentification sécurisée.',
      color: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-500',
    },
    {
      icon: BarChart3,
      title: 'Suivi & rapports',
      desc: 'Historique de la maison, suivi des demandes et rapports hebdomadaires automatisés.',
      color: 'bg-yellow-50 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-500',
    },
    {
      icon: Users,
      title: 'Mémoire familiale',
      desc: 'Préférences mémorisées pour chacun : musique, température, habitudes — et suggestions personnalisées.',
      color: 'bg-copper/10 dark:bg-copper/10 text-copper',
    },
  ];

  return (
    <section className="py-16 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeUp} className="text-center mb-12">
          <Badge variant="outline" className="border-amber-200 dark:border-amber-700 text-amber-600 dark:text-amber-400 mb-4 bg-background">
            <Zap className="w-3 h-3 mr-1" /> Fonctionnalités
          </Badge>
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
            Tout ce dont vous avez besoin
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Une plateforme complète propulsée par les meilleures IA du marché, à une fraction du coût.
          </p>
          <div className="mt-5 flex justify-center">
            <Link href="/modules" className="inline-flex items-center gap-1 text-sm font-semibold text-amber-500 hover:text-amber-600 transition-colors">
              Voir tous les modules
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>

        <motion.div variants={stagger} initial="initial" whileInView="animate" viewport={{ once: true, amount: 0.1 }}
          className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f) => (
            <motion.div key={f.title} variants={staggerItem}>
              <Card className="h-full border-border bg-card hover:border-amber-200 dark:hover:border-amber-800 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 p-6 py-0">
                <div className={`w-11 h-11 rounded-xl ${f.color} flex items-center justify-center mb-4`}>
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ HOW IT WORKS ═══ */

function HowItWorks() {
  const steps = [
    {
      icon: ScanLine,
      step: '01',
      title: 'Scannez un QR Code',
      desc: "Chacun scanne le QR code et accède en 2 secondes à l'assistant IA et à son interface personnalisée.",
    },
    {
      icon: Brain,
      step: '02',
      title: 'Recevez des suggestions IA',
      desc: "L'IA Gemini analyse les demandes en temps réel et propose des réponses intelligentes, des recommandations et des suggestions contextuelles.",
    },
    {
      icon: Sparkles,
      step: '03',
      title: "Vivez l'expérience connectée",
      desc: "Profitez d'une assistance 24h/24 : rappels, alertes, appels automatiques et suggestions personnalisées.",
    },
  ];

  return (
    <section className="py-16 sm:py-24 bg-muted/50 relative overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] bg-amber-200/10 dark:bg-amber-500/5 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 relative">
        <motion.div {...fadeUp} className="text-center mb-14">
          <Badge variant="outline" className="border-amber-200 dark:border-amber-700 text-amber-600 dark:text-amber-400 mb-4 bg-background">
            <Clock className="w-3 h-3 mr-1" /> Simple et rapide
          </Badge>
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
            Comment ça marche
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Trois étapes suffisent pour simplifier le quotidien de toute la famille.
          </p>
        </motion.div>

        <motion.div variants={stagger} initial="initial" whileInView="animate" viewport={{ once: true, amount: 0.15 }}
          className="grid md:grid-cols-3 gap-8 lg:gap-12">
          {steps.map((s, i) => (
            <motion.div key={s.step} variants={staggerItem} className="relative text-center group">
              {i < steps.length - 1 && (
                <div className="hidden md:block absolute top-10 left-[calc(50%+40px)] w-[calc(100%-80px)] h-px">
                  <div className="w-full h-full bg-gradient-to-r from-amber-300 dark:from-amber-700 via-amber-200 dark:via-amber-800 to-transparent" />
                  <ArrowRight className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 text-amber-300 dark:text-amber-700 -mt-px" />
                </div>
              )}
              <div className="relative inline-flex flex-col items-center mb-5">
                <div className="w-20 h-20 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800/40 flex items-center justify-center mb-3 group-hover:scale-105 group-hover:shadow-lg group-hover:shadow-amber-500/10 transition-all duration-500 relative">
                  <s.icon className="w-8 h-8 text-amber-500 dark:text-amber-400" />
                  <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                    {s.step}
                  </span>
                </div>
              </div>
              <h3 className="text-lg font-bold text-foreground mb-2">{s.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-xs mx-auto">{s.desc}</p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ DEMO CTA ═══ */

function DemoCTA() {
  return (
    <section className="py-16 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeUp}>
          <div className="relative rounded-2xl border border-amber-200 dark:border-amber-800 bg-card p-[1px] overflow-hidden">
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500 opacity-20 dark:opacity-30 pointer-events-none" />
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500" />
            <div className="relative bg-card rounded-2xl p-8 sm:p-12 lg:p-16 text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-900/40 border border-amber-200/60 dark:border-amber-700/40 mb-6">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Expérience interactive</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
                Testez Maellis maintenant
              </h2>
              <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8 leading-relaxed">
                Une démonstration complète avec réponse vocale IA. Découvrez l&apos;expérience
                Famille — directement dans votre navigateur.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <Link href="/demo">
                  <Button size="lg" className="bg-amber-500 hover:bg-amber-600 text-white font-semibold px-10 h-12 shadow-lg shadow-amber-500/25 hover:shadow-xl hover:shadow-amber-500/30 text-base transition-all duration-300">
                    <Sparkles className="w-4 h-4 mr-2" />
                    Lancer la démo
                  </Button>
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-6 mt-8">
                {[
                  { icon: Home, label: 'Démo Famille' },
                  { icon: MessageSquare, label: 'Réponse vocale' },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <item.icon className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ PRICING PREVIEW ═══ */

function PricingPreview() {
  return (
    <section className="py-16 sm:py-24 bg-muted/50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeUp} className="text-center mb-12">
          <Badge variant="outline" className="border-emerald-200 dark:border-emerald-700 text-emerald-600 dark:text-emerald-400 mb-4 bg-background">
            <DollarSign className="w-3 h-3 mr-1" /> Tarifs simples
          </Badge>
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
            Commencez gratuitement, évoluez quand vous voulez
          </h2>
        </motion.div>

        <motion.div variants={stagger} initial="initial" whileInView="animate" viewport={{ once: true, amount: 0.1 }}
          className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-4xl mx-auto">
          {/* Free */}
          <motion.div variants={staggerItem}>
            <Card className="h-full border-border bg-card p-6 py-0 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
              <p className="text-sm font-semibold text-foreground mb-1">Base</p>
              <p className="text-3xl font-bold text-foreground mb-1">0€</p>
              <p className="text-xs text-muted-foreground mb-4">pour toujours</p>
              <div className="space-y-2">
                {['Assistant vocal', 'Météo & Actualités', 'Mur familial'].map(f => (
                  <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </Card>
          </motion.div>

          {/* Sécurité */}
          <motion.div variants={staggerItem}>
            <Card className="h-full border-border bg-card p-6 py-0 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
              <p className="text-sm font-semibold text-foreground mb-1">Sécurité</p>
              <p className="text-3xl font-bold text-foreground mb-1">6,90€</p>
              <p className="text-xs text-muted-foreground mb-4">/mois</p>
              <div className="space-y-2">
                {['Safe Arrival', 'Appel IA Urgence', 'Détection intrusion & SOS'].map(f => (
                  <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </Card>
          </motion.div>

          {/* Famille Zen */}
          <motion.div variants={staggerItem}>
            <Card className="h-full border-border bg-card p-6 py-0 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
              <p className="text-sm font-semibold text-foreground mb-1">Famille Zen</p>
              <p className="text-3xl font-bold text-foreground mb-1">12,90€</p>
              <p className="text-xs text-muted-foreground mb-4">/mois</p>
              <div className="space-y-2">
                {['Recettes avancées', 'Agenda familial', 'Contrôle parental'].map(f => (
                  <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </Card>
          </motion.div>
        </motion.div>

        <div className="text-center mt-8">
          <Link href="/pricing">
            <Button variant="outline" className="border-border text-muted-foreground hover:bg-muted">
              Voir tous les détails
              <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ═══ MAIN PAGE ═══ */

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <SiteNavbar activePage="/" />
      <main className="flex-1">
        <Hero />
        <ParticulierSection />
        <Features />
        <HowItWorks />
        <DemoCTA />
        <PricingPreview />
      </main>
      <SiteFooter />
    </div>
  );
}
