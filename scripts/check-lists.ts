import { prisma } from '@/lib/db';

async function main() {
  const lists = await prisma.shoppingList.findMany({
    orderBy: { createdAt: 'desc' },
    take: 6,
    select: { name: true, status: true, createdAt: true, completedAt: true, _count: { select: { items: true } } },
  });
  console.log(JSON.stringify(lists, null, 1));
  await prisma.$disconnect();
}
void main();
