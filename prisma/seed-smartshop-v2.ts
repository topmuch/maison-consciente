/**
 * ═══════════════════════════════════════════════════════════════
 * SMARTSHOP V2 — Seed de démonstration (foyer « Villa Maellis »)
 *
 * Usage : npx tsx prisma/seed-smartshop-v2.ts   (ou bun via tsx)
 *
 * Crée (si absents) :
 *   • Utilisateur démo  : admin@maellis.com / Maellis2025!
 *   • Liste active guidée avec articles coché/non-cochés
 *   • Catalogue + historique de prix (dont une hausse > 10 % →
 *     démo de l'alerte Amina)
 *   • Favoris récurrents
 *   • Frigo pré-rempli (Frigo / Congélateur / Placard)
 *   • Session passée clôturée (historique + ticket + CSV)
 * ═══════════════════════════════════════════════════════════════
 */

import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const EMAIL = process.env.DEMO_EMAIL || 'admin@maellis.com';
const PASSWORD = process.env.DEMO_PASSWORD || 'Maellis2025!';

async function main() {
  console.log('\n🛒 Seed SmartShop v2 — Villa Maellis\n');

  /* ── Foyer ── */
  let household = await prisma.household.findFirst();
  if (!household) {
    household = await prisma.household.create({
      data: { name: 'Villa Maellis', type: 'home' },
    });
    console.log(`✅ Foyer créé : ${household.name}`);
  }

  /* ── Utilisateur démo ── */
  let user = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (!user) {
    const passwordHash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
    user = await prisma.user.create({
      data: {
        email: EMAIL,
        name: 'Awa',
        passwordHash,
        role: 'owner',
        householdId: household.id,
      },
    });
    console.log(`✅ Utilisateur démo créé : ${EMAIL} / ${PASSWORD}`);
  } else {
    console.log(`ℹ️  Utilisateur déjà présent : ${EMAIL}`);
  }

  const householdId = household.id;

  /* ── Catalogue + historique de prix ── */
  const products = [
    {
      barcode: '2000000000017',
      name: 'Riz basmati 5 kg',
      brand: 'Uncle Rays',
      category: 'alimentaire',
      prices: [420000, 435000, 450000], // FCFA (centimes)
    },
    {
      barcode: '2000000000024',
      name: 'Lait demi-écrémé 1 L',
      brand: 'Diffa Lait',
      category: 'produits laitiers',
      prices: [80000, 85000, 95000], // +11.8 % → démo alerte
    },
    {
      barcode: '2000000000031',
      name: 'Huile de palme 1 L',
      brand: 'Teranga',
      category: 'alimentaire',
      prices: [180000, 200000],
    },
  ];
  for (const p of products) {
    await prisma.productCatalog.upsert({
      where: { householdId_barcode: { householdId, barcode: p.barcode } },
      create: {
        householdId,
        barcode: p.barcode,
        name: p.name,
        brand: p.brand,
        category: p.category,
        lastPriceCents: p.prices[p.prices.length - 1],
        lastBoughtAt: new Date(Date.now() - 6 * 86400000),
        source: 'manual',
      },
      update: {},
    });
    const existing = await prisma.priceHistory.count({ where: { householdId, barcode: p.barcode } });
    if (existing === 0) {
      /* Chronologique : plus ancien d'abord, dernier prix = plus récent */
      const n = p.prices.length;
      for (let k = 0; k < n; k++) {
        await prisma.priceHistory.create({
          data: {
            householdId,
            barcode: p.barcode,
            productName: p.name,
            priceCents: p.prices[k],
            storeName: 'Auchan Liberté 6',
            recordedAt: new Date(Date.now() - (n - 1 - k) * 9 * 86400000),
          },
        });
      }
    }
  }
  console.log(`✅ Catalogue + historique de prix (${products.length} produits)`);

  /* ── Liste active guidée ── */
  const activeExists = await prisma.shoppingList.findFirst({
    where: { householdId, status: 'active' },
  });
  if (!activeExists) {
    const list = await prisma.shoppingList.create({
      data: { householdId, name: 'Courses de la semaine', guidedMode: true, budgetCents: 2000000 },
    });
    const items: Array<{
      name: string; barcode: string | null; priceCents: number; quantity: number;
      unit: string; category: string; aisle: string; isChecked: boolean; checkedBy?: string;
    }> = [
      { name: 'Riz basmati 5 kg', barcode: '2000000000017', priceCents: 450000, quantity: 1, unit: 'sachet', category: 'alimentaire', aisle: 'Épicerie', isChecked: false },
      { name: 'Lait demi-écrémé 1 L', barcode: '2000000000024', priceCents: 95000, quantity: 4, unit: 'litre', category: 'produits laitiers', aisle: 'Frais', isChecked: false },
      { name: 'Huile de palme 1 L', barcode: '2000000000031', priceCents: 200000, quantity: 1, unit: 'litre', category: 'alimentaire', aisle: 'Épicerie', isChecked: false },
      { name: 'Tomates fraîches 1 kg', barcode: null, priceCents: 120000, quantity: 1, unit: 'kg', category: 'légumes', aisle: 'Fruits & Légumes', isChecked: true, checkedBy: 'Awa' },
      { name: 'Pain complet', barcode: null, priceCents: 50000, quantity: 2, unit: 'pièce', category: 'boulangerie', aisle: 'Boulangerie', isChecked: true, checkedBy: 'Awa' },
    ];
    let order = 0;
    for (const i of items) {
      await prisma.shoppingListItem.create({
        data: {
          householdId,
          listId: list.id,
          barcode: i.barcode,
          productName: i.name,
          priceCents: i.priceCents,
          quantity: i.quantity,
          unit: i.unit,
          category: i.category,
          aisle: i.aisle,
          isChecked: i.isChecked,
          checkedAt: i.isChecked ? new Date(Date.now() - 3600000) : null,
          checkedBy: i.isChecked ? (i.checkedBy ?? null) : null,
          sortOrder: order++,
        },
      });
    }
    const spent = items.filter((i) => i.isChecked).reduce((s, i) => s + i.priceCents * i.quantity, 0);
    await prisma.shoppingList.update({ where: { id: list.id }, data: { spentCents: spent } });
    console.log(`✅ Liste active « ${list.name} » (${items.length} articles)`);
  }

  /* ── Favoris ── */
  const favCount = await prisma.shoppingFavorite.count({ where: { householdId } });
  if (favCount === 0) {
    const favs = [
      { name: 'Huile de palme 1 L', unit: 'litre', category: 'alimentaire' },
      { name: 'Riz basmati 5 kg', unit: 'sachet', category: 'alimentaire' },
      { name: 'Sucre en poudre 1 kg', unit: 'sachet', category: 'alimentaire' },
      { name: 'Café moulu 250 g', unit: 'pack', category: 'alimentaire' },
    ];
    let order = 0;
    for (const f of favs) {
      await prisma.shoppingFavorite.create({
        data: { householdId, name: f.name, unit: f.unit, category: f.category, sortOrder: order++ },
      });
    }
    console.log(`✅ Favoris (${favs.length})`);
  }

  /* ── Frigo ── */
  const fridgeCount = await prisma.fridgeItem.count({ where: { householdId } });
  if (fridgeCount === 0) {
    const day = (n: number) => new Date(Date.now() + n * 86400000);
    const fridgeItems = [
      { name: 'Yaourts nature x4', category: 'laitier', quantity: 4, unit: 'pot', expirationDate: day(2), location: 'frigo', estimatedPriceCents: 280000, addedBy: 'Awa', addedFrom: 'smartshop' },
      { name: 'Mangues', category: 'fruits_legumes', quantity: 5, unit: 'pièce', expirationDate: day(4), location: 'frigo', estimatedPriceCents: 250000, addedBy: 'Awa', addedFrom: 'smartshop' },
      { name: 'Poulet entier', category: 'viande', quantity: 1, unit: 'kg', expirationDate: day(1), location: 'frigo', estimatedPriceCents: 450000, addedBy: 'Awa', addedFrom: 'smartshop' },
      { name: 'Steaks hachés (surgelés)', category: 'congele', quantity: 6, unit: 'pièce', expirationDate: day(45), location: 'congelateur', estimatedPriceCents: 540000, addedBy: 'Awa', addedFrom: 'smartshop' },
      { name: 'Riz basmati 5 kg', category: 'conserves', quantity: 1, unit: 'sachet', expirationDate: day(180), location: 'placard', estimatedPriceCents: 450000, addedBy: 'Awa', addedFrom: 'smartshop' },
      { name: 'Spaghetti 500 g', category: 'conserves', quantity: 3, unit: 'pack', expirationDate: day(120), location: 'placard', estimatedPriceCents: 105000, addedBy: 'Awa', addedFrom: 'manual' },
    ];
    for (const f of fridgeItems) {
      await prisma.fridgeItem.create({ data: { householdId, ...f, purchaseDate: new Date(Date.now() - 4 * 86400000) } });
    }
    console.log(`✅ Frigo pré-rempli (${fridgeItems.length} produits)`);
  }

  /* ── Session passée (historique + ticket) ── */
  const sessionCount = await prisma.shoppingSession.count({ where: { householdId } });
  if (sessionCount === 0) {
    const closedAt = new Date(Date.now() - 6 * 86400000);
    const startedAt = new Date(closedAt.getTime() - 2 * 3600000);
    const sessionItems = [
      { barcode: null, name: 'Poulet fermier', brand: null, imageUrl: null, category: 'viande', quantity: 2, unit: 'kg', unitPriceCents: 420000 },
      { barcode: '2000000000024', name: 'Lait demi-écrémé 1 L', brand: 'Diffa Lait', imageUrl: null, category: 'produits laitiers', quantity: 6, unit: 'litre', unitPriceCents: 85000 },
      { barcode: null, name: 'Œufs x12', brand: null, imageUrl: null, category: 'alimentaire', quantity: 1, unit: 'boîte', unitPriceCents: 180000 },
      { barcode: null, name: 'Savon de Marseille', brand: null, imageUrl: null, category: 'hygiène', quantity: 3, unit: 'pièce', unitPriceCents: 60000 },
    ];
    const totalCents = sessionItems.reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);
    await prisma.shoppingSession.create({
      data: {
        householdId,
        status: 'closed',
        currency: 'XOF',
        items: sessionItems,
        totalCents,
        storeName: 'Auchan Liberté 6',
        openedAt: startedAt,
        closedAt,
      },
    });
    const completedList = await prisma.shoppingList.create({
      data: {
        householdId,
        name: 'Gros courses du mois',
        guidedMode: true,
        status: 'completed',
        startedAt,
        completedAt: closedAt,
        spentCents: totalCents,
        storeName: 'Auchan Liberté 6',
      },
    });
    let order = 0;
    for (const i of sessionItems) {
      await prisma.shoppingListItem.create({
        data: {
          householdId,
          listId: completedList.id,
          barcode: i.barcode,
          productName: i.name,
          brand: i.brand,
          imageUrl: i.imageUrl,
          category: i.category,
          aisle: 'Divers',
          quantity: i.quantity,
          unit: i.unit,
          priceCents: i.unitPriceCents,
          isChecked: true,
          checkedAt: closedAt,
          checkedBy: 'Awa',
          sortOrder: order++,
        },
      });
    }
    console.log(`✅ Session passée clôturée (${sessionItems.length} articles, ${Math.round(totalCents / 100)} F)`);
  }

  console.log('\n🎉 Seed SmartShop v2 terminé.\n');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
