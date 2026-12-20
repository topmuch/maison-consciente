import { db } from "@/core/db";

/* ═══════════════════════════════════════════════════════════════
   SCAN ENTRY — Helper partagé « QR entrée »

   Les messages vocaux/texte laissés par les invités sur le QR de
   l'entrée sont épinglés à la zone « Entrée » du foyer. Le portail
   QR salon les agrège dans son onglet Messages (Feature 3).
   ═══════════════════════════════════════════════════════════════ */

/** Mêmes mots-clés que le portail (portal-view / scan API) + porch. */
export const ENTRY_ZONE_REGEX = /entr|hall|couloir|porch/i;

/** Préfixe des messages vocaux stockés dans Message.content. */
export const VOICE_MESSAGE_PREFIX = "MAELLIS_AUDIO:";

/** Identifiants des zones « entrée » d'un foyer (nom reconnu par le regex). */
export async function findEntranceZoneIds(householdId: string): Promise<string[]> {
  const zones = await db.zone
    .findMany({ where: { householdId }, select: { id: true, name: true } })
    .catch(() => [] as Array<{ id: string; name: string }>);
  return (zones ?? []).filter((z) => ENTRY_ZONE_REGEX.test(z.name)).map((z) => z.id);
}
