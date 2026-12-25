/* Seed de test — foyer + membre (QR personnel) + promo — pour tester SmartShop v33 en local */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const house = await prisma.household.upsert({
    where: { id: 'shop-v33-test-house' },
    update: {},
    create: {
      id: 'shop-v33-test-house',
      name: 'Villa SmartShop v33',
      type: 'home',
    },
  });

  const member = await prisma.familyMember.upsert({
    where: { scanQrToken: 'test-member-token-33' },
    update: { householdId: house.id, isActive: true },
    create: {
      householdId: house.id,
      name: 'Ousmane',
      role: 'Parent',
      trackingToken: 'test-tracking-token-33',
      scanQrToken: 'test-member-token-33',
      isActive: true,
      consentGiven: true,
    },
  });

  const promo = await prisma.shopPromo.upsert({
    where: { id: 'test-promo-riz-33' },
    update: { active: true },
    create: {
      id: 'test-promo-riz-33',
      householdId: house.id,
      title: 'Riz parfumé 5 kg',
      storeName: 'Auchan Liberté 6',
      category: 'alimentaire',
      oldPriceCents: 5500,
      newPriceCents: 4000,
      note: 'Limité à 2 par client',
      active: true,
      createdByName: 'Admin',
    },
  });

  console.log('SEEDED:', { house: house.id, member: member.name, token: member.scanQrToken, promo: promo.title });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
