import { prisma } from '@/lib/db';

// ═══════════════════════════════════════════════════════════════
// ASSISTANT NAME — Source de vérité unique
//
// Le foyer personnalise le nom de son assistant (ex. « Amina »)
// via Dashboard → Paramètres → Voix. Ce nom est stocké dans
// Household.voiceSettings.assistantName (JSON).
//
// TOUT texte parlé ou affiché par l'assistant doit passer par
// ces helpers — plus aucun « Maellis » codé en dur côté serveur.
// ═══════════════════════════════════════════════════════════════

/** Nom de marque par défaut (identité produit), utilisé tant que le foyer n'a rien choisi. */
export const DEFAULT_ASSISTANT_NAME = 'Maellis';

/**
 * Lit le nom personnalisé de l'assistant pour un foyer.
 * @param householdId — id du foyer (optionnel : fallback sur le défaut)
 */
export async function getAssistantName(householdId?: string | null): Promise<string> {
  if (!householdId) return DEFAULT_ASSISTANT_NAME;
  try {
    const hh = await prisma.household.findUnique({
      where: { id: householdId },
      select: { voiceSettings: true },
    });
    const vs = hh?.voiceSettings as Record<string, unknown> | null;
    const raw = vs?.assistantName;
    if (typeof raw === 'string' && raw.trim()) return raw.trim().slice(0, 30);
  } catch {
    /* défaut silencieux */
  }
  return DEFAULT_ASSISTANT_NAME;
}

/**
 * Personnalise un texte : remplace les mentions de la marque par le nom réel
 * de l'assistant du foyer. Gère les cas principales (« Maellis », « maellis », « MELIS »).
 */
export function personalizeText(text: string, name: string): string {
  if (!name || name === DEFAULT_ASSISTANT_NAME) return text;
  return text
    .replace(/Maellis/g, name)
    .replace(/maellis/g, name.toLowerCase())
    .replace(/MELIS/g, name.toUpperCase())
    .replace(/MAELLIS/g, name.toUpperCase());
}

/**
 * Variantes du mot de réveil à reconnaître/stripper dans une commande vocale
 * (casse + forme sans accents). Le mot de réveil suit automatiquement le nom.
 */
export function wakeWordVariants(name: string): string[] {
  const n = (name || DEFAULT_ASSISTANT_NAME).trim();
  if (n === DEFAULT_ASSISTANT_NAME) return ['Maellis', 'maellis', 'MELIS', 'maèllis'];
  const lower = n.toLowerCase();
  const noAccent = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const upper = n.toUpperCase();
  return Array.from(new Set([n, lower, noAccent, upper].filter(Boolean)));
}
