'use client';

import { motion } from 'framer-motion';
import {
  Shield,
  Home,
  Heart,
  Zap,
  Star,
  ArrowRight,
  Sparkles,
  Users,
  ChefHat,
  Calendar,
  Lock,
  Clock,
  MessageSquare,
  ShoppingBag,
  Baby,
} from 'lucide-react';
import Link from 'next/link';
import { SiteNavbar } from '@/components/layout/SiteNavbar';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/* ═══════════════════════════════════════════════════════
   PRICING PAGE — Maellis (Light SaaS Design System)
   Modular pricing: Base gratuite + Modules premium
   ═══════════════════════════════════════════════════════ */

/* ─── Animation Variants ─── */
const easeOut = [0.22, 1, 0.36, 1] as [number, number, number, number];

const fadeUp = {
  initial: { opacity: 0, y: 30 },
  whileInView: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, ease: easeOut },
  },
  viewport: { once: true, amount: 0.2 },
};

const stagger = {
  initial: { opacity: 0 },
  whileInView: {
    opacity: 1,
    transition: { staggerChildren: 0.15 },
  },
  viewport: { once: true },
};

const staggerItem = {
  initial: { opacity: 0, y: 30 },
  whileInView: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, ease: easeOut },
  },
};

/* ─── Pricing Plans ─── */
const plans = [
  {
    id: 'base',
    name: 'Maellis Base',
    price: '0\u202F\u20AC',
    period: '/mois',
    description: "L'essentiel pour une maison connectée intelligente.",
    features: [
      { icon: MessageSquare, text: 'Assistant Vocal (Web Speech)' },
      { icon: Star, text: 'Météo & Actualités' },
      { icon: ChefHat, text: 'Recettes basiques' },
      { icon: Home, text: 'Contrôle domotique simple' },
      { icon: Users, text: 'Mur familial' },
      { icon: Heart, text: 'Support communautaire' },
    ],
    cta: 'Commencer gratuitement',
    ctaLink: '/connexion',
    popular: false,
    iconColor: 'text-amber-500',
    iconBg: 'bg-amber-50 dark:bg-amber-500/10',
  },
  {
    id: 'safe-arrival',
    name: 'Pack Sécurité',
    price: '6,90\u202F\u20AC',
    period: '/mois',
    description: "La tranquillité d'esprit absolue pour votre famille.",
    features: [
      { icon: Shield, text: 'Safe Arrival (Surveillance enfants/parents)' },
      { icon: Zap, text: "Appel IA Urgence (Retell AI) aux secours" },
      { icon: Lock, text: "Détection d'intrusion & SOS" },
      { icon: MessageSquare, text: 'Alertes SMS/Email automatiques' },
      { icon: Clock, text: 'Historique des arrivées/départs' },
      { icon: Heart, text: 'Support prioritaire 24/7' },
    ],
    cta: 'Activer la Sécurité',
    ctaLink: '/connexion',
    popular: false,
    iconColor: 'text-amber-600',
    iconBg: 'bg-amber-50 dark:bg-amber-500/10',
  },
  {
    id: 'family-zen',
    name: 'Pack Famille Zen',
    price: '12,90\u202F\u20AC',
    period: '/mois',
    description: 'Tout pour organiser et apaiser le quotidien.',
    features: [
      { icon: Shield, text: 'Inclut le Pack Sécurité' },
      { icon: ChefHat, text: 'Recettes Avancées & Chef IA' },
      { icon: Calendar, text: 'Agenda Familial Partagé' },
      { icon: Heart, text: 'Bien-être & Méditation guidée' },
      { icon: Baby, text: 'Contrôle Parental Intelligent' },
      { icon: ShoppingBag, text: 'Liste de courses automatique' },
    ],
    cta: 'Choisir Famille Zen',
    ctaLink: '/connexion',
    popular: false,
    iconColor: 'text-orange-500',
    iconBg: 'bg-orange-50 dark:bg-orange-500/10',
  },
];

/* ─── FAQ ─── */
const faqItems = [
  {
    q: 'Puis-je changer de formule à tout moment ?',
    a: "Oui, vous pouvez upgrader ou downgrader votre abonnement en un clic depuis votre espace client. Le prorata est calculé automatiquement.",
  },
  {
    q: 'Y a-t-il un engagement minimum ?',
    a: 'Aucun engagement. Tous nos plans sont sans engagement, vous pouvez résilier à tout moment.',
  },
  {
    q: "Comment fonctionne l'essai gratuit ?",
    a: "Le plan Base est entièrement gratuit et sans limite de temps. Les modules premium bénéficient de 14 jours d'essai sans carte bancaire.",
  },
  {
    q: 'Mes données sont-elles sécurisées ?',
    a: 'Absolument. Toutes les données sont chiffrées AES-256. Nous sommes conformes RGPD et vos données restent sur nos serveurs européens.',
  },
  {
    q: "Puis-je ajouter des modules plus tard ?",
    a: "Oui, chaque module est disponible à la carte. Activez le Pack Sécurité ou le Pack Famille Zen quand vous en avez besoin : l'activation est immédiate et la facturation est calculée au prorata.",
  },
  {
    q: "Comment fonctionne l'assistant vocal ?",
    a: "Appuyez sur le micro ou scannez le QR code : Maellis écoute, comprend et répond à voix haute, en français comme dans 7 autres langues. Vos échanges restent chiffrés et rien n'est partagé sans votre accord.",
  },
];

/* ─── Main Component ─── */
export default function PricingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* ═══ NAVBAR ═══ */}
      <SiteNavbar activePage="/pricing" />

      {/* ═══ HEADER ═══ */}
      <section className="relative pt-28 sm:pt-32 pb-12 px-4">
        {/* Decorative glow */}
        <div
          className="absolute top-16 left-1/2 -translate-x-1/2 w-[600px] h-[350px] rounded-full blur-[120px] opacity-20 pointer-events-none"
          style={{ background: 'radial-gradient(circle, #f59e0b 0%, transparent 70%)' }}
        />

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: easeOut }}
          className="max-w-4xl mx-auto text-center relative z-10"
        >
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <Badge
              variant="outline"
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium tracking-wide uppercase mb-6"
            >
              <Sparkles className="w-3 h-3" />
              Tarification Transparente
            </Badge>
          </motion.div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-['--font-playfair'] mb-4 tracking-tight text-foreground">
            Choisissez votre{' '}
            <span className="text-amber-600 dark:text-amber-400">sérénité</span>
          </h1>

          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Une base gratuite puissante. Des modules premium à la carte pour composer le Maellis parfait pour votre foyer.
          </p>
        </motion.div>
      </section>

      {/* ═══ PRICING GRID (Individual Plans) ═══ */}
      <section className="py-12 md:py-16 px-4">
        <div className="max-w-6xl mx-auto">
          <motion.div {...fadeUp} className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-['--font-playfair'] mb-3 tracking-tight text-foreground">
              Choisissez un{' '}
              <span className="text-amber-600 dark:text-amber-400">module individuel</span>
            </h2>
            <p className="text-sm text-muted-foreground max-w-lg mx-auto">
              Composez votre Maellis idéal en ajoutant uniquement les modules dont vous avez besoin.
            </p>
          </motion.div>

          <motion.div {...stagger} className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 items-start">
            {plans.map((plan) => (
              <motion.div
                key={plan.id}
                variants={staggerItem}
              >
                <Card className="group h-full hover:shadow-md hover:border-amber-300 dark:hover:border-amber-500/30 transition-all duration-300 rounded-2xl">
                  <CardHeader>
                    <CardTitle className="text-xl md:text-2xl font-['--font-playfair'] text-foreground">
                      {plan.name}
                    </CardTitle>
                    <CardDescription className="leading-relaxed">
                      {plan.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="flex-1">
                    {/* Price */}
                    <div className="mb-6 flex items-baseline gap-1">
                      <span className="text-4xl md:text-5xl font-bold text-foreground">{plan.price}</span>
                      <span className="text-muted-foreground text-sm">{plan.period}</span>
                    </div>

                    {/* Features */}
                    <ul className="space-y-3">
                      {plan.features.map((feat, i) => (
                        <li key={i} className="flex items-start gap-3 text-sm">
                          <div className={`mt-0.5 p-1.5 rounded-md ${plan.iconBg}`}>
                            <feat.icon
                              className={`w-3.5 h-3.5 ${plan.iconColor}`}
                              strokeWidth={2}
                            />
                          </div>
                          <span className="text-muted-foreground leading-relaxed">{feat.text}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>

                  <CardFooter>
                    <Link href={plan.ctaLink} className="w-full">
                      <Button
                        variant="outline"
                        className="w-full py-3 rounded-xl font-semibold group-hover:bg-amber-50 dark:group-hover:bg-amber-500/10 group-hover:border-amber-300 dark:group-hover:border-amber-500/30 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-all duration-300"
                      >
                        {plan.cta} <ArrowRight size={16} />
                      </Button>
                    </Link>
                  </CardFooter>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ═══ CUSTOM CTA ═══ */}
      <section className="py-16 md:py-20 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <motion.h2 {...fadeUp} className="font-['--font-playfair'] text-3xl md:text-4xl mb-4 tracking-tight text-foreground">
            Envie de <span className="text-amber-600 dark:text-amber-400">personnaliser</span> ?
          </motion.h2>
          <motion.p {...fadeUp} className="text-muted-foreground text-base max-w-lg mx-auto mb-8">
            Ajoutez uniquement ce dont vous avez besoin. Changez à tout moment, sans engagement.
          </motion.p>
          <motion.div {...fadeUp}>
            <Link href="/connexion">
              <Button
                size="lg"
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold shadow-md hover:shadow-lg transition-all duration-300 px-8 py-4 rounded-xl"
              >
                Construire mon pack sur mesure <Zap size={18} />
              </Button>
            </Link>
          </motion.div>
        </div>
      </section>

      {/* ═══ FAQ ═══ */}
      <section className="py-16 md:py-20 px-4 bg-muted/40">
        <div className="max-w-3xl mx-auto">
          <motion.h2 {...fadeUp} className="font-['--font-playfair'] text-3xl md:text-4xl text-center text-foreground mb-4 tracking-tight">
            Questions <span className="text-amber-600 dark:text-amber-400">fréquentes</span>
          </motion.h2>
          <motion.p {...fadeUp} className="text-center text-muted-foreground text-base max-w-lg mx-auto mb-12">
            Tout ce que vous devez savoir sur nos tarifs.
          </motion.p>

          <motion.div {...stagger} className="space-y-4">
            {faqItems.map((faq, i) => (
              <motion.div
                key={i}
                variants={staggerItem}
              >
                <Card className="hover:border-amber-200 dark:hover:border-amber-500/20 transition-all duration-300 rounded-2xl">
                  <CardContent className="p-6">
                    <h3 className="text-base font-semibold text-foreground mb-2 flex items-start gap-3">
                      <span className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0">Q.</span>
                      {faq.q}
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed pl-7">{faq.a}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ═══ FOOTER ═══ */}
      <SiteFooter />
    </div>
  );
}
