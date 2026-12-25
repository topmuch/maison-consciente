/* ═══════════════════════════════════════════════════════════
   SEED TEST V36 — foyer de test pour valider :
   - le nouveau design QR personnel (images réelles des pièces)
   - le scanner SmartShop (fix « ouverture de la caméra »)
   Idempotent : réutilise le foyer/membre existants s'ils existent.
   ═══════════════════════════════════════════════════════════ */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const HOUSEHOLD_NAME = 'Foyer Test V36';
const MEMBER_TOKEN = 'v36test-awa-token';
const ZONES = [
  ['Cuisine', 'v36-test-cuisine'],
  ['Salon', 'v36-test-salon'],
  ['Chambre', 'v36-test-chambre'],
  ['Salle de bain', 'v36-test-bain'],
  ['Entrée', 'v36-test-entree'],
  ['Bureau', 'v36-test-bureau'],
  ['Terrasse', 'v36-test-terrasse'],
  ['Jardin', 'v36-test-jardin'],
  ['Garage', 'v36-test-garage'],
] as const;

async function main() {
  /* Foyer */
  let household = await prisma.household.findFirst({ where: { name: HOUSEHOLD_NAME } });
  if (!household) {
    household = await prisma.household.create({ data: { name: HOUSEHOLD_NAME } });
    console.log('✓ Household créé', household.id);
  } else {
    console.log('✓ Household existant', household.id);
  }

  /* Zones (upsert par qrCode unique) */
  for (const [name, qr] of ZONES) {
    await prisma.zone.upsert({
      where: { qrCode: qr },
      update: { name, householdId: household.id },
      create: { householdId: household.id, name, qrCode: qr, icon: 'home' },
    });
  }
  console.log('✓ Zones prêtes :', ZONES.length);

  /* Membre — le scanQrToken EST l'autorisation */
  const member = await prisma.familyMember.upsert({
    where: { scanQrToken: MEMBER_TOKEN },
    update: { isActive: true, name: 'Awa', householdId: household.id },
    create: {
      householdId: household.id,
      name: 'Awa',
      role: 'Parent',
      avatarColor: '#22E3C0',
      trackingToken: 'v36test-tracking-' + Math.random().toString(36).slice(2),
      scanQrToken: MEMBER_TOKEN,
      isActive: true,
      consentGiven: true,
      consentGivenAt: new Date(),
    },
  });
  console.log('✓ Membre Awa prêt — token :', MEMBER_TOKEN);

  /* Liste de courses active avec articles (dont un vrai EAN Nutella) */
  const existing = await prisma.shoppingList.findFirst({
    where: { householdId: household.id, status: 'active' },
  });
  if (!existing) {
    const list = await prisma.shoppingList.create({
      data: {
        householdId: household.id,
        name: 'Mes courses',
        status: 'active',
        guidedMode: true,
        items: {
          create: [
            { householdId: household.id, productName: 'Nutella', brand: 'Ferrero', barcode: '3017620422003', category: 'alimentaire', quantity: 1, unit: 'pièce', priceCents: 4500, sortOrder: 0 },
            { householdId: household.id, productName: 'Cristaline 6×1,5 L', barcode: '3268840001008', category: 'boissons', quantity: 1, unit: 'pack', priceCents: 2100, sortOrder: 1 },
            { householdId: household.id, productName: 'Riz basmati 1 kg', category: 'alimentaire', quantity: 2, unit: 'kg', priceCents: 3200, sortOrder: 2 },
          ],
        },
      },
    });
    console.log('✓ Liste créée', list.id, '— 3 articles');
  } else {
    console.log('✓ Liste active existante', existing.id);
  }

  console.log('SEED OK — MEMBER_TOKEN=' + MEMBER_TOKEN);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
