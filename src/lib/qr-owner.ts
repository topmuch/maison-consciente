import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════════════
   QR OWNER — résolution du membre par token QR personnel
   + détermination du statut « propriétaire du foyer »

   Le QR personnel (FamilyMember.scanQrToken) EST l'autorisation
   des pages publiques /m/<token> — le même modèle que /api/family/scan.
   Pour exposer des fonctions d'ADMINISTRATION depuis ce même QR
   (bouton « Mode Admin » du QR personnel du propriétaire), il faut
   prouver que le membre scanné est bien le PROPRIÉTAIRE du foyer :

     1. le membre est lié à un compte utilisateur (userId) dont le
        rôle est « owner » ou « superadmin » du même foyer ;
     2. OU son email correspond au contactEmail du foyer ;
     3. OU son email correspond à un compte owner/superadmin du foyer.

   Ces vérifications sont refaites CÔTÉ SERVEUR à chaque requête —
   le bouton côté client n'est qu'un raccourci d'affichage : un
   QR membre « simple » ne peut jamais atteindre les actions admin
   même en forgeant des requêtes directes vers /api/admin/qr.
   ═══════════════════════════════════════════════════════════════ */

export interface ResolvedQrMember {
  id: string;
  name: string;
  role: string;
  email: string | null;
  userId: string | null;
  householdId: string;
  avatarColor: string | null;
  isActive: boolean;
}

/** Résout un membre par son token QR personnel (gère les préfixes MQLS —
    même tolérance que /api/family/scan-zones) */
export async function resolveMemberByToken(
  raw: string
): Promise<ResolvedQrMember | null> {
  const token = raw.trim();
  if (!token) return null;
  const candidates = Array.from(
    new Set([
      token,
      token.replace(/^MQLS:/i, ""),
      token.replace(/^MQLS[:-]/i, ""),
    ])
  );
  for (const candidate of candidates) {
    const member = await prisma.familyMember.findUnique({
      where: { scanQrToken: candidate },
      select: {
        id: true,
        name: true,
        role: true,
        email: true,
        userId: true,
        householdId: true,
        avatarColor: true,
        isActive: true,
      },
    });
    if (member) return member;
  }
  return null;
}

/** Le membre scanné est-il le propriétaire du foyer ?
    (compte lié owner/superadmin, email = contactEmail, ou email =
    email d'un compte owner/superadmin du foyer) */
export async function isOwnerMember(member: ResolvedQrMember): Promise<boolean> {
  // 1. Lien direct vers un compte utilisateur propriétaire du même foyer
  if (member.userId) {
    const user = await prisma.user.findUnique({
      where: { id: member.userId },
      select: { role: true, householdId: true },
    });
    if (
      user &&
      user.householdId === member.householdId &&
      (user.role === "owner" || user.role === "superadmin")
    ) {
      return true;
    }
  }

  // 2/3. Email du membre = contactEmail du foyer OU email d'un compte
  //      owner/superadmin du foyer
  const email = member.email?.trim().toLowerCase();
  if (email) {
    const household = await prisma.household.findUnique({
      where: { id: member.householdId },
      select: { contactEmail: true },
    });
    if (household?.contactEmail && household.contactEmail.trim().toLowerCase() === email) {
      return true;
    }
    const ownerUser = await prisma.user.findFirst({
      where: {
        householdId: member.householdId,
        role: { in: ["owner", "superadmin"] },
      },
      select: { email: true },
    });
    if (ownerUser?.email && ownerUser.email.trim().toLowerCase() === email) {
      return true;
    }
  }

  return false;
}
