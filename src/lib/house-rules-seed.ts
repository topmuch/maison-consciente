import { db } from '@/core/db';
import { HOUSE_RULES_TEMPLATES } from './house-rules-templates';

/* ═══════════════════════════════════════════════════════════════
   SEED « RÈGLES DE LA MAISON » (v26.0)

   • À l'inscription : les 40 templates (30 actives / 10 désactivées)
     sont injectés dans la nouvelle maison (isTemplate: true).
   • Au premier chargement des maisons plus anciennes : même seed,
     idempotent (uniquement les templateKey absents).
   • Mise à jour future : ajouter des templates au catalogue → ils sont
     poussés automatiquement à TOUTES les maisons (import différentiel).
   • Compat legacy : les anciennes HouseRule (champ `text` du module
     Connaissances) deviennent des règles personnalisées actives.
   ═══════════════════════════════════════════════════════════════ */

export interface SeedResult {
  imported: number;
  migrated: number;
  alreadySeeded: boolean;
}

/** Insère les templates du catalogue absents + migre les règles legacy. */
export async function seedHouseRulesForHousehold(householdId: string): Promise<SeedResult> {
  // 1. Règles legacy (champ text seul) → règles personnalisées actives
  const legacy = await db.houseRule.findMany({
    where: { householdId, title: '' },
    select: { id: true, text: true },
  });
  for (const r of legacy) {
    await db.houseRule.update({
      where: { id: r.id },
      data: {
        title: r.text.trim().slice(0, 120),
        description: 'Règle créée depuis les Connaissances d\u2019Amina',
        category: 'autre',
        isActive: true,
        triggerType: 'manual',
        triggerCondition: 'manual',
        recipients: JSON.stringify(['all']),
        defaultMessage: r.text.trim(),
        isTemplate: false,
        createdBy: 'owner',
      },
    });
  }

  // 2. Import différentiel : uniquement les templateKey encore absents
  const existingKeys = await db.houseRule.findMany({
    where: { householdId, isTemplate: true, templateKey: { not: null } },
    select: { templateKey: true },
  });
  const present = new Set(existingKeys.map((e) => e.templateKey));
  const missing = HOUSE_RULES_TEMPLATES.filter((t) => !present.has(t.templateKey));

  if (missing.length > 0) {
    await db.houseRule.createMany({
      data: missing.map((t) => ({
        householdId,
        text: `${t.title} — ${t.description}`,
        title: t.title,
        description: t.description,
        category: t.category,
        isActive: t.isActive,
        triggerType: t.triggerType,
        triggerTime: t.triggerTime,
        triggerCondition: t.triggerCondition,
        daysOfWeek: JSON.stringify(t.daysOfWeek),
        recipients: JSON.stringify(t.recipients),
        defaultMessage: t.defaultMessage,
        voice: t.voice,
        intensity: t.intensity,
        isTemplate: true,
        templateKey: t.templateKey,
        priority: t.priority,
        createdBy: 'system',
      })),
    });
  }

  return {
    imported: missing.length,
    migrated: legacy.length,
    alreadySeeded: missing.length === 0,
  };
}
