import { prisma } from '@/lib/db';

async function main() {
  const hh = await prisma.household.findFirst();
  if (!hh) throw new Error('No household');
  const id = hh.id;
  await prisma.shoppingListItem.deleteMany({ where: { householdId: id } });
  await prisma.shoppingList.deleteMany({ where: { householdId: id } });
  await prisma.shoppingSession.deleteMany({ where: { householdId: id } });
  await prisma.priceHistory.deleteMany({ where: { householdId: id } });
  await prisma.productCatalog.deleteMany({ where: { householdId: id } });
  await prisma.fridgeItem.deleteMany({ where: { householdId: id } });
  await prisma.shoppingFavorite.deleteMany({ where: { householdId: id } });
  console.log('Données SmartShop du foyer réinitialisées.');
  await prisma.$disconnect();
}
void main();
