'use server';

import { db } from '@/lib/db';
import { getOptionalAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════
   MAELLIS — Subscription Server Actions

   Statut d'abonnement du foyer (formule particulier).
   ═══════════════════════════════════════════════════════ */

export async function getSubscriptionStatus(householdId: string) {
  try {
    const auth = await getOptionalAuthUser();
    if (auth && householdId !== auth.householdId) {
      return { subscriptionPlan: 'free', subscriptionStatus: 'inactive', subscriptionEndsAt: null, stripeCustomerId: null };
    }
    const household = await db.household.findUnique({
      where: { id: householdId },
      select: {
        subscriptionPlan: true,
        subscriptionStatus: true,
        subscriptionEndsAt: true,
        stripeCustomerId: true,
      },
    });
    return household || { subscriptionPlan: 'free', subscriptionStatus: 'inactive', subscriptionEndsAt: null, stripeCustomerId: null };
  } catch {
    return { subscriptionPlan: 'free', subscriptionStatus: 'inactive', subscriptionEndsAt: null, stripeCustomerId: null };
  }
}
