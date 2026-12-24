'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Crown, Sparkles, Star, Gem, RefreshCw, Check, Pause, Play, XCircle, Search, Loader2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { GlassCard } from '@/components/shared/glass-card';

/* ═══════════════════════════════════════════════════════
   TYPES
   ═══════════════════════════════════════════════════════ */

interface PlanDefinition {
  id: string;
  name: string;
  priceCents: number;
  icon: typeof Crown;
  features: string[];
  color: string;
  bg: string;
  borderColor: string;
  badgeColor: string;
}

interface SubscriptionData {
  plans: Array<{
    id: string;
    name: string;
    priceCents: number;
    features: string[];
    counts: Record<string, number>;
  }>;
}

/* ═══════════════════════════════════════════════════════
   PLAN DEFINITIONS
   ═══════════════════════════════════════════════════════ */

const planDefs: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Gratuit',
    priceCents: 0,
    icon: Sparkles,
    features: ['1 foyer', '2 utilisateurs', '3 zones QR', 'Assistant basique'],
    color: 'text-muted-foreground',
    bg: 'bg-muted/30',
    borderColor: 'border-border',
    badgeColor: 'bg-muted/80 text-muted-foreground',
  },
  {
    id: 'starter',
    name: 'Starter',
    priceCents: 1900,
    icon: Star,
    features: ['1 foyer', '5 utilisateurs', '10 zones QR', 'Assistance email', 'IA conversationnelle'],
    color: 'text-blue-500',
    bg: 'bg-blue-500/5',
    borderColor: 'border-blue-500/20',
    badgeColor: 'bg-blue-500/10 text-blue-500',
  },
  {
    id: 'comfort',
    name: 'Confort',
    priceCents: 4900,
    icon: Crown,
    features: ['1 foyer', 'Utilisateurs illimités', 'Zones illimitées', 'Assistance prioritaire', 'IA vocale avancée', 'Tablette affichage', 'Recettes IA'],
    color: 'text-[var(--accent-primary)]',
    bg: 'bg-[var(--accent-primary)]/5',
    borderColor: 'border-[var(--accent-primary)]/20',
    badgeColor: 'bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]',
  },
  {
    id: 'prestige',
    name: 'Prestige',
    priceCents: 9900,
    icon: Gem,
    features: ['Foyers multiples', 'Tout illimité', 'Conciergerie IA complète', 'API complète', 'Support dédié', 'Modules hospitalité', 'Analytics avancés', 'Personnalisation blanche'],
    color: 'text-copper',
    bg: 'bg-copper/5',
    borderColor: 'border-copper/20',
    badgeColor: 'bg-copper/10 text-copper',
  },
];

/* ═══════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════ */

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (delay: number) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  }),
};

const formatPrice = (cents: number) => {
  if (cents === 0) return 'Gratuit';
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
};

const tierOrder: Record<string, number> = { free: 0, starter: 1, comfort: 2, prestige: 3, pro: 4 };

/* ═══════════════════════════════════════════════════════
   GESTION DES ABONNEMENTS CLIENTS (v20.0)
   Ajouter une formule, suspendre, réactiver, résilier —
   via PUT /api/admin/subscriptions (réservé superadmin).
   ═══════════════════════════════════════════════════════ */

interface AdminHousehold {
  id: string;
  name: string;
  subscriptionPlan: string;
  subscriptionStatus: string;
  subscriptionEndsAt: string | null;
  _count?: { users: number; zones: number; messages: number };
  users?: Array<{ id: string; email: string; name: string; role: string }>;
}

const planBadgeCls: Record<string, string> = {
  free: 'bg-muted/80 text-muted-foreground',
  starter: 'bg-blue-500/10 text-blue-500',
  comfort: 'bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]',
  prestige: 'bg-copper/10 text-copper',
  pro: 'bg-purple-500/10 text-purple-400',
};

const statusMeta: Record<string, { cls: string; label: string }> = {
  active: { cls: 'bg-emerald-500/10 text-emerald-500', label: 'Actif' },
  trialing: { cls: 'bg-blue-500/10 text-blue-400', label: 'Essai' },
  inactive: { cls: 'bg-muted/80 text-muted-foreground', label: 'Inactif' },
  past_due: { cls: 'bg-amber-500/10 text-amber-500', label: 'Impayé' },
  canceled: { cls: 'bg-red-500/10 text-red-400', label: 'Résilié' },
};

function HouseholdsManager({ onChanged }: { onChanged?: () => void }) {
  const [households, setHouseholds] = useState<AdminHousehold[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/households');
      if (res.ok) {
        const json = await res.json();
        setHouseholds(json.households || []);
      }
    } catch { /* silencieux */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (
    h: AdminHousehold,
    action: 'set' | 'activate' | 'deactivate' | 'cancel',
    plan?: string,
  ) => {
    if (busyId) return;
    setBusyId(h.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/subscriptions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ householdId: h.id, action, plan }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const done = action === 'set' && plan
          ? `formule changée → ${planDefs.find((p) => p.id === plan)?.name || plan}`
          : action === 'activate' ? 'abonnement réactivé'
          : action === 'deactivate' ? 'abonnement suspendu'
          : 'abonnement résilié';
        setFeedback({ ok: true, text: `${h.name} — ${done}` });
        await load();
        onChanged?.();
      } else {
        setFeedback({ ok: false, text: json?.error || 'Action impossible' });
      }
    } catch {
      setFeedback({ ok: false, text: 'Erreur réseau' });
    } finally {
      setBusyId(null);
    }
  };

  const ownerEmail = (h: AdminHousehold) =>
    h.users?.find((u) => u.role === 'owner' || u.role === 'superadmin')?.email || h.users?.[0]?.email || '—';

  const filtered = households.filter((h) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return h.name.toLowerCase().includes(q) || ownerEmail(h).toLowerCase().includes(q);
  });

  return (
    <GlassCard className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-serif font-bold text-foreground flex items-center gap-2">
            <Crown className="w-5 h-5 text-[#fbbf24]" />
            Gestion des abonnements clients
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ajouter / changer de formule, suspendre, réactiver ou résilier l&apos;abonnement d&apos;un foyer
          </p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un foyer…"
            className="pl-9 pr-3 py-2 rounded-xl bg-muted/40 border border-border text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/40 w-56"
            aria-label="Rechercher un foyer"
          />
        </div>
      </div>

      {feedback && (
        <div
          className={`mb-4 rounded-xl border px-4 py-2.5 text-sm ${
            feedback.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-red-500/30 bg-red-500/10 text-red-400'
          }`}
          role="status"
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Aucun foyer trouvé</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((h) => {
            const status = statusMeta[h.subscriptionStatus] || { cls: 'bg-muted/80 text-muted-foreground', label: h.subscriptionStatus };
            const currentPlan = h.subscriptionPlan;
            const busy = busyId === h.id;
            return (
              <div
                key={h.id}
                className="rounded-2xl border border-border bg-muted/20 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Foyer + propriétaire */}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{h.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {ownerEmail(h)} · {h._count?.users ?? 0} utilisateur(s)
                    </p>
                  </div>

                  {/* Formule + statut */}
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${planBadgeCls[currentPlan] || 'bg-muted/80 text-muted-foreground'}`}>
                      {planDefs.find((p) => p.id === currentPlan)?.name || currentPlan}
                    </span>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${status.cls}`}>
                      {status.label}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary)]" />
                    ) : (
                      <>
                        {/* Changer / ajouter une formule */}
                        <div className="flex items-center gap-1 rounded-xl border border-border bg-background/40 p-1">
                          {planDefs.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              disabled={busy || p.id === currentPlan}
                              onClick={() => act(h, 'set', p.id)}
                              title={p.id === currentPlan ? 'Formule actuelle' : `Passer en ${p.name}`}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all duration-200 disabled:opacity-45 ${
                                p.id === currentPlan
                                  ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                              }`}
                            >
                              {p.name}
                            </button>
                          ))}
                        </div>

                        {/* Suspendre / Réactiver */}
                        {(h.subscriptionStatus === 'active' || h.subscriptionStatus === 'trialing') && (
                          <button
                            type="button"
                            onClick={() => act(h, 'deactivate')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-500 hover:bg-amber-500/20 transition-all duration-200"
                          >
                            <Pause className="w-3.5 h-3.5" />
                            Suspendre
                          </button>
                        )}
                        {h.subscriptionStatus !== 'active' && h.subscriptionStatus !== 'canceled' && (
                          <button
                            type="button"
                            onClick={() => act(h, 'activate')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20 transition-all duration-200"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Réactiver
                          </button>
                        )}

                        {/* Résilier */}
                        {h.subscriptionStatus !== 'canceled' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Résilier définitivement l'abonnement de « ${h.name} » ?`)) {
                                act(h, 'cancel');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-all duration-200"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Résilier
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}

/* ═══════════════════════════════════════════════════════
   SUBSCRIPTIONS PANEL
   ═══════════════════════════════════════════════════════ */

export function SubscriptionsPanel() {
  const [data, setData] = useState<SubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSubscriptions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/subscriptions');
      if (res.ok) {
        const result = await res.json();
        setData(result);
      }
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSubscriptions(); }, [fetchSubscriptions]);

  const totalSubscribers = data?.plans?.reduce(
    (sum, p) => sum + (p.counts.active || 0) + (p.counts.trialing || 0), 0
  ) || 0;

  const totalMRR = data?.plans?.reduce((sum, p) => {
    const active = p.counts.active || 0;
    const trialing = p.counts.trialing || 0;
    return sum + (active + trialing) * p.priceCents;
  }, 0) || 0;

  return (
    <div className="space-y-6">
      {/* ═══ SUMMARY CARDS ═══ */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <motion.div custom={0} variants={fadeUp} initial="hidden" animate="visible">
          <GlassCard className="p-5">
            <p className="text-xs text-muted-foreground tracking-wide uppercase font-medium">MRR estimé</p>
            <p className="text-2xl font-serif font-bold mt-1 text-[var(--accent-primary)]">
              {loading ? '—' : formatPrice(totalMRR)}
            </p>
            <p className="text-[10px] text-muted-foreground/70 mt-1">Revenu mensuel récurrent</p>
          </GlassCard>
        </motion.div>
        <motion.div custom={0.06} variants={fadeUp} initial="hidden" animate="visible">
          <GlassCard className="p-5">
            <p className="text-xs text-muted-foreground tracking-wide uppercase font-medium">Abonnés actifs</p>
            <p className="text-2xl font-serif font-bold mt-1 text-emerald-500">
              {loading ? '—' : totalSubscribers}
            </p>
            <p className="text-[10px] text-muted-foreground/70 mt-1">actifs + en essai</p>
          </GlassCard>
        </motion.div>
        <motion.div custom={0.12} variants={fadeUp} initial="hidden" animate="visible">
          <GlassCard className="p-5">
            <p className="text-xs text-muted-foreground tracking-wide uppercase font-medium">Plans disponibles</p>
            <p className="text-2xl font-serif font-bold mt-1 text-foreground">{planDefs.length}</p>
            <p className="text-[10px] text-muted-foreground/70 mt-1">Gratuit → Prestige</p>
          </GlassCard>
        </motion.div>
      </div>

      {/* ═══ GESTION DES ABONNEMENTS CLIENTS ═══ */}
      <motion.div custom={0.16} variants={fadeUp} initial="hidden" animate="visible">
        <HouseholdsManager onChanged={fetchSubscriptions} />
      </motion.div>

      {/* ═══ PLAN CARDS ═══ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {planDefs.map((plan, i) => {
          const Icon = plan.icon;
          const planData = data?.plans?.find((p) => p.id === plan.id);
          const activeCount = planData?.counts?.active || 0;
          const trialingCount = planData?.counts?.trialing || 0;
          const pastDueCount = planData?.counts?.past_due || 0;

          return (
            <motion.div
              key={plan.id}
              custom={0.2 + i * 0.08}
              variants={fadeUp}
              initial="hidden"
              animate="visible"
            >
              <GlassCard className={`p-6 ${plan.borderColor} relative overflow-hidden`}>
                {/* Popular badge for Comfort */}
                {plan.id === 'comfort' && (
                  <div className="absolute top-3 right-3">
                    <Badge className="bg-[var(--accent-primary)] text-white border-0 text-[9px] px-2 py-0.5 rounded-full">
                      Populaire
                    </Badge>
                  </div>
                )}

                {/* Header */}
                <div className="flex items-center gap-3 mb-4">
                  <div className={`w-11 h-11 rounded-xl ${plan.bg} flex items-center justify-center`}>
                    <Icon className={`w-5 h-5 ${plan.color}`} />
                  </div>
                  <div>
                    <h3 className="text-lg font-serif font-bold text-foreground">{plan.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {loading ? '...' : `${activeCount + trialingCount} abonné${activeCount + trialingCount !== 1 ? 's' : ''}`}
                    </p>
                  </div>
                </div>

                {/* Price */}
                <div className="mb-5">
                  <span className={`text-3xl font-serif font-bold ${plan.color}`}>
                    {formatPrice(plan.priceCents)}
                  </span>
                  {plan.priceCents > 0 && (
                    <span className="text-sm text-muted-foreground">/mois</span>
                  )}
                </div>

                {/* Features */}
                <ul className="space-y-2 mb-5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Check className={`w-4 h-4 shrink-0 ${plan.color}`} />
                      {feat}
                    </li>
                  ))}
                </ul>

                {/* Stats */}
                <div className="flex gap-3 pt-4 border-t border-border">
                  <div className="flex-1 text-center">
                    <p className="text-lg font-bold text-emerald-500">{activeCount}</p>
                    <p className="text-[10px] text-muted-foreground">Actifs</p>
                  </div>
                  <div className="flex-1 text-center">
                    <p className="text-lg font-bold text-blue-500">{trialingCount}</p>
                    <p className="text-[10px] text-muted-foreground">Essais</p>
                  </div>
                  <div className="flex-1 text-center">
                    <p className="text-lg font-bold text-red-500">{pastDueCount}</p>
                    <p className="text-[10px] text-muted-foreground">Retard</p>
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
