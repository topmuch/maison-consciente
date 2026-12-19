/* ═════════════════════════════════════════════════════════
   PANTRY UTILS — statut de stock partagé (API + scan)
   ═════════════════════════════════════════════════════════ */

export type PantryStatusKind = "ok" | "low" | "missing";

/**
 * Statut d'un produit selon son seuil d'alerte :
 * quantity <= minQuantity        → "missing" (manquant, à racheter)
 * quantity <= minQuantity * 2    → "low" (bientôt épuisé)
 */
export function pantryStatus(quantity: number, minQuantity: number): PantryStatusKind {
  if (quantity <= minQuantity) return "missing";
  if (quantity <= minQuantity * 2) return "low";
  return "ok";
}
