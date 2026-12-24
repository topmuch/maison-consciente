import { db } from '@/core/db';

/* ═══ Règles de la maison — contrôle d'accès (v26.0) ═══
   Activation, modification et création : PROPRIÉTAIRE UNIQUEMENT
   (QR Maître — rôle owner/superadmin). Consultation : tous les
   membres du foyer. */
export async function isOwnerUser(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  return user?.role === 'owner' || user?.role === 'superadmin';
}
