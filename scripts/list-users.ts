import { prisma } from '@/lib/db';

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, name: true, role: true, householdId: true },
    take: 15,
  });
  console.log('USERS:', JSON.stringify(users, null, 1));
  const hh = await prisma.household.findMany({ select: { id: true, name: true }, take: 8 });
  console.log('HOUSEHOLDS:', JSON.stringify(hh));
  await prisma.$disconnect();
}
void main();
