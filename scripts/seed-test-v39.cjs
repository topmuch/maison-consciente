/* Seed de test V39 — Sonnette interne
   Foyer Diop : zones Salon/Cuisine/Chambre + membres Ousmane/Aminata/Léa,
   scans récents pour la présence (Aminata → Cuisine, etc.) */
const { PrismaClient } = require('/home/z/my-project/maison-consciente/node_modules/@prisma/client');
const p = new PrismaClient();

async function main() {
  // Nettoyage des résidus d'un run précédent (idempotent)
  await p.internalCall.deleteMany({ where: { household: { name: { contains: 'Diop' } } } });
  await p.memberScan.deleteMany({ where: { member: { name: { in: ['Ousmane', 'Aminata', 'Léa'] } } } });
  await p.familyMember.deleteMany({ where: { name: { in: ['Ousmane', 'Aminata', 'Léa'] } } });
  await p.zone.deleteMany({ where: { qrCode: { in: ['salon-test39', 'cuisine-test39', 'chambre-test39'] } } });
  await p.household.deleteMany({ where: { name: 'Foyer Diop (test v39)' } });

  const hh = await p.household.create({ data: { name: 'Foyer Diop (test v39)' } });
  const salon = await p.zone.create({ data: { householdId: hh.id, name: 'Salon', qrCode: 'salon-test39', color: '#6B46C1' } });
  const cuisine = await p.zone.create({ data: { householdId: hh.id, name: 'Cuisine', qrCode: 'cuisine-test39', color: '#22E3C0' } });
  const chambre = await p.zone.create({ data: { householdId: hh.id, name: 'Chambre', qrCode: 'chambre-test39', color: '#3B82F6' } });

  const mk = (name, role, color, token, dnd) => ({
    householdId: hh.id, name, role, avatarColor: color,
    scanQrToken: token, trackingToken: `track-${token}`, isActive: true,
    memberPreferences: dnd ? JSON.stringify({ dnd }) : JSON.stringify({}),
  });
  const ousmane = await p.familyMember.create({ data: mk('Ousmane', 'Parent', '#d4a853', 'test39-ousmane-token') });
  const aminata = await p.familyMember.create({ data: mk('Aminata', 'Parent', '#EC4899', 'test39-aminata-token') });
  const lea = await p.familyMember.create({ data: mk('Léa', 'Child', '#3B82F6', 'test39-lea-token') });

  const now = Date.now();
  await p.memberScan.create({ data: { householdId: hh.id, memberId: ousmane.id, zoneId: salon.id, source: 'qr_personnel', createdAt: new Date(now - 5 * 60 * 1000) } });
  await p.memberScan.create({ data: { householdId: hh.id, memberId: aminata.id, zoneId: cuisine.id, source: 'qr_personnel', createdAt: new Date(now - 10 * 60 * 1000) } });
  await p.memberScan.create({ data: { householdId: hh.id, memberId: lea.id, zoneId: chambre.id, source: 'qr_personnel', createdAt: new Date(now - 30 * 60 * 1000) } });

  console.log('SEEDED:', JSON.stringify({
    householdId: hh.id,
    zones: { salon: salon.qrCode, cuisine: cuisine.qrCode, chambre: chambre.qrCode },
    members: { ousmane: ousmane.id, aminata: aminata.id, lea: lea.id },
  }));
  await p.$disconnect();
}

main().catch((e) => { console.error('SEED ERR:', e.message); process.exit(1); });
