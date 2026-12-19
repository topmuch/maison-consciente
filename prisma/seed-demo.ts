/* ═══════════════════════════════════════════════════════
   SEED DÉMO — Foyer famille Maellis + zones QR
   (environnement de démonstration — idempotent)
   Usage : bunx tsx prisma/seed-demo.ts
   ═══════════════════════════════════════════════════════ */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  let household = await prisma.household.findFirst();

  if (!household) {
    household = await prisma.household.create({
      data: { name: 'Maison Maellis', type: 'home' },
    });
    console.log('Foyer créé : Maison Maellis');
  } else {
    console.log(`Foyer existant : ${household.name}`);
  }

  const zones: Array<{ name: string; slug: string; icon: string; color: string }> = [
    { name: 'Salon', slug: 'salon-demo', icon: 'Sofa', color: '#00e5d0' },
    { name: 'Cuisine', slug: 'cuisine-demo', icon: 'Utensils', color: '#ff6b4a' },
    { name: 'Chambre', slug: 'chambre-demo', icon: 'Bed', color: '#8b5cf6' },
    { name: 'Entrée', slug: 'entree-demo', icon: 'DoorOpen', color: '#34d399' },
  ];

  for (const z of zones) {
    await prisma.zone.upsert({
      where: { qrCode: z.slug },
      update: {},
      create: {
        householdId: household.id,
        name: z.name,
        icon: z.icon,
        color: z.color,
        qrCode: z.slug,
      },
    });
    console.log(`Zone prête : ${z.name} → /scan/${z.slug}`);
  }

  const members: Array<{ name: string; role: string; color: string }> = [
    { name: 'Ousmane', role: 'Parent', color: '#00e5d0' },
    { name: 'Aminata', role: 'Parent', color: '#ff6b4a' },
    { name: 'Léa', role: 'Child', color: '#8b5cf6' },
  ];

  for (const m of members) {
    const exists = await prisma.familyMember.findFirst({
      where: { householdId: household.id, name: m.name },
      select: { id: true },
    });
    if (!exists) {
      await prisma.familyMember.create({
        data: {
          householdId: household.id,
          name: m.name,
          role: m.role,
          avatarColor: m.color,
          trackingToken: crypto.randomUUID(),
        },
      });
    }
  }
  console.log('Membres famille prêts : Ousmane, Aminata, Léa');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
