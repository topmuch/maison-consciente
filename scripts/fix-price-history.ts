import { prisma } from '@/lib/db';

async function main() {
  await prisma.priceHistory.deleteMany({
    where: { barcode: { in: ['2000000000017', '2000000000024', '2000000000031'] } },
  });
  console.log('Historique de prix démo réinitialisé.');
  await prisma.$disconnect();
}
void main();
