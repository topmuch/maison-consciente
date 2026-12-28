/* Seed de test V42 — Écran de veille premium
   Étend le foyer de test V39/V40 : 5 pièces (sidebar), menu du
   jour avec note chef, RDV (Appointment avec LIEU) + rappel +
   événement agenda, produits frigo (péremptions réalistes),
   photos bibliothèque, météo ville Dakar. Idempotent.
   Sorte un JSON d'état pour les scripts de test. */
const fs = require('fs');
const { PrismaClient } = require('/home/z/my-project/maison-consciente/node_modules/@prisma/client');
const p = new PrismaClient();

const HH_NAME = 'Foyer Diop (test v39)';
const SLUGS = ['salon-test39', 'cuisine-test39', 'chambre-test39', 'entree-test42', 'bain-test42'];

function calendarMidnight(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(12, 0, 0, 0);
  return d;
}

async function main() {
  // Nettoyage idempotent
  await p.internalCall.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.fridgeItem.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.mediaItem.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.appointment.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.calendarEvent.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.reminder.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.weeklyMenu.deleteMany({ where: { household: { name: HH_NAME } } });
  await p.memberScan.deleteMany({ where: { member: { name: { in: ['Ousmane', 'Aminata', 'Léa'] } } } });
  await p.familyMember.deleteMany({ where: { name: { in: ['Ousmane', 'Aminata', 'Léa'] } } });
  await p.zone.deleteMany({ where: { qrCode: { in: SLUGS } } });
  await p.household.deleteMany({ where: { name: HH_NAME } });
  await p.weatherCache.deleteMany({ where: { cacheKey: 'geo-14.72,-17.47' } });

  const hh = await p.household.create({
    data: {
      name: HH_NAME,
      cityName: 'Dakar',
      timezone: 'Africa/Dakar',
      // Coordonnées GPS du foyer (météo localisée — même format que
      // le dashboard « Ville & coordonnées ») : Sicap Liberté, Dakar
      coordinates: { lat: 14.7167, lon: -17.4677 },
    },
  });

  const mkZone = (name, qrCode, color) =>
    p.zone.create({ data: { householdId: hh.id, name, qrCode, color } });
  const salon = await mkZone('Salon', 'salon-test39', '#6B46C1');
  const cuisine = await mkZone('Cuisine', 'cuisine-test39', '#22E3C0');
  const chambre = await mkZone('Chambre', 'chambre-test39', '#3B82F6');
  const entree = await mkZone('Entrée', 'entree-test42', '#F59E0B');
  const bain = await mkZone('Salle de bain', 'bain-test42', '#8B5CF6');

  const mk = (name, role, color, token) => ({
    householdId: hh.id, name, role, avatarColor: color,
    scanQrToken: token, trackingToken: `track-${token}`, isActive: true,
    memberPreferences: JSON.stringify({}),
  });
  const ousmane = await p.familyMember.create({ data: mk('Ousmane', 'Parent', '#d4a853', 'test39-ousmane-token') });
  const aminata = await p.familyMember.create({ data: mk('Aminata', 'Parent', '#EC4899', 'test39-aminata-token') });
  const lea = await p.familyMember.create({ data: mk('Léa', 'Child', '#3B82F6', 'test39-lea-token') });

  // Présences réelles : Ousmane salon (il y a 5 min), Aminata cuisine (10 min), Léa absente
  const now = Date.now();
  await p.memberScan.create({ data: { householdId: hh.id, memberId: ousmane.id, zoneId: salon.id, source: 'qr_personnel', createdAt: new Date(now - 5 * 60 * 1000) } });
  await p.memberScan.create({ data: { householdId: hh.id, memberId: aminata.id, zoneId: cuisine.id, source: 'qr_personnel', createdAt: new Date(now - 10 * 60 * 1000) } });

  // Menu du jour (jour actuel fuseau Dakar) + note chef
  const dayDakar = Number(new Intl.DateTimeFormat('en', { timeZone: 'Africa/Dakar', weekday: 'short' }).format(new Date()) === 'Sun' ? 0 : new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Dakar' })).getDay());
  await p.weeklyMenu.create({ data: { householdId: hh.id, dayOfWeek: dayDakar, mealType: 'lunch', dishName: 'Poulet yassa', mealTime: '12:30' } });
  await p.weeklyMenu.create({ data: { householdId: hh.id, dayOfWeek: dayDakar, mealType: 'dinner', dishName: 'Thieboudienne', mealTime: '20:00', notes: 'Cuisiné par Aminata' } });

  // Prochain RDV : Appointment AVEC LIEU (20 h) + rappel santé (72 h) + agenda (6 j)
  const appt = await p.appointment.create({
    data: { householdId: hh.id, title: 'Dentiste Léa', date: new Date(now + 20 * 3600 * 1000), location: 'Cabinet Dr. Ndiaye — Sicap Liberté' },
  });
  const rem = await p.reminder.create({
    data: { householdId: hh.id, text: 'Vaccins bébé', triggerAt: new Date(now + 72 * 3600 * 1000) },
  });
  const cal = await p.calendarEvent.create({
    data: { householdId: hh.id, title: 'Anniversaire Mame', date: calendarMidnight(6), type: 'birthday' },
  });

  // Frigo : poulet expire AUJOURD'HUI, yaourt demain, 6 produits frais
  const mkFridge = (name, category, days, quantity) =>
    p.fridgeItem.create({
      data: {
        householdId: hh.id, name, category, quantity,
        unit: quantity > 1 ? 'pièce' : 'kg',
        expirationDate: new Date(now + days * 86400000),
        location: 'frigo', addedFrom: 'manual', addedBy: 'Aminata',
      },
    });
  const poulet = await mkFridge('Poulet frais', 'viande', 0, 1);
  const yaourt = await mkFridge('Yaourt Velouté', 'laitier', 1, 4);
  const fresh = [];
  fresh.push(await mkFridge('Mangues', 'fruits_legumes', 4, 6));
  fresh.push(await mkFridge('Cristaline 1,5 L', 'autre', 30, 6));
  fresh.push(await mkFridge('Bissap maison', 'autre', 3, 1));
  fresh.push(await mkFridge('Poisson thiof', 'poissons', 2, 2));
  fresh.push(await mkFridge('Pain', 'boulangerie', 2, 1));
  fresh.push(await mkFridge('Lait demi-écrémé', 'laitier', 6, 2));

  // Photos bibliothèque (3 images réelles du repo)
  const fsLib = require('fs');
  const photoDefs = [
    ['public/smartshop/courses.webp', 'Courses au marché Kermel'],
    ['public/smartshop/splash.webp', 'Rayons du supermarché'],
    ['public/zones/terrasse.webp', 'Terrasse au coucher du soleil'],
  ];
  for (const [file, name] of photoDefs) {
    const b64 = fsLib.readFileSync(file).toString('base64');
    await p.mediaItem.create({ data: { householdId: hh.id, name, mimeType: 'image/webp', size: b64.length, data: b64 } });
  }

  // Appel en attente : Aminata (cuisine) → Ousmane (salon), statut sent
  const call = await p.internalCall.create({
    data: {
      householdId: hh.id,
      fromMemberId: aminata.id, fromName: 'Aminata', fromZoneId: cuisine.id, fromRoomLabel: 'Cuisine',
      toMemberId: ousmane.id, toName: 'Ousmane', toZoneId: salon.id, toRoomLabel: 'Salon',
      kind: 'quick', categoryId: 'repas', text: 'Le dîner est prêt', urgent: false, status: 'sent',
    },
  });

  const state = {
    householdId: hh.id,
    zones: {
      salon: salon.qrCode, cuisine: cuisine.qrCode, chambre: chambre.qrCode,
      entree: entree.qrCode, bain: bain.qrCode,
    },
    members: { ousmane: ousmane.id, aminata: aminata.id, lea: lea.id },
    appointmentId: appt.id, reminderId: rem.id, calendarEventId: cal.id,
    fridge: { poulet: poulet.id, yaourt: yaourt.id, fresh: fresh.map((f) => f.id) },
    pendingCallId: call.id,
  };
  fs.writeFileSync('/home/z/my-project/scripts/v42-seed-state.json', JSON.stringify(state, null, 2));
  console.log('SEEDED:', JSON.stringify(state));
  await p.$disconnect();
}

main().catch((e) => { console.error('SEED ERR:', e.message); process.exit(1); });
