/* ═══════════════════════════════════════════════════════════
   SEED TEST V37 — foyer de test complet pour valider :
   - carte famille (FamilyMap : membres positionnés + geofences)
   - QR personnel V36 (images réelles) + bouton mode sombre/clair
   - SmartShop V37 (voix, stats supermarché GPS)
   Idempotent. Basé sur seed-test-v36.ts.
   ═══════════════════════════════════════════════════════════ */
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const HOUSEHOLD_NAME = 'Foyer Test V36';
const MEMBER_TOKEN = 'v36test-awa-token';
const LOGIN_EMAIL = 'test@maison.test';
const LOGIN_PASSWORD = 'Password123!';

/* Dakar — coordonnées réalistes pour la carte famille */
const HOME = { lat: 14.7167, lng: -17.4677 }; // Dakar centre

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

const MEMBERS = [
  { name: 'Awa', role: 'Parent', color: '#22E3C0', status: 'home', dLat: 0.0004, dLng: 0.0003, battery: 82, consent: true },
  { name: 'Moussa', role: 'Parent', color: '#6B46C1', status: 'work', dLat: -0.006, dLng: 0.008, battery: 45, consent: true },
  { name: 'Fatou', role: 'Child', color: '#FF7A59', status: 'school', dLat: 0.009, dLng: -0.007, battery: 67, consent: true },
  { name: 'Ndèye', role: 'Elderly', color: '#d4a853', status: 'offline', dLat: null, dLng: null, battery: null, consent: false },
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

  /* Utilisateur dashboard (login réel via /api/auth/login) */
  const existingUser = await prisma.user.findUnique({ where: { email: LOGIN_EMAIL } });
  if (!existingUser) {
    const passwordHash = await argon2.hash(LOGIN_PASSWORD);
    await prisma.user.create({
      data: {
        email: LOGIN_EMAIL,
        passwordHash,
        name: 'Admin Test',
        role: 'owner',
        householdId: household.id,
      },
    });
    console.log('✓ User créé :', LOGIN_EMAIL, '/', LOGIN_PASSWORD);
  } else {
    console.log('✓ User existant :', LOGIN_EMAIL);
  }

  /* Geofences — Maison (home) + École */
  const fenceData = [
    { name: 'Maison', type: 'home', lat: HOME.lat, lng: HOME.lng, radius: 150, color: '#3ee6a0' },
    { name: 'École Cours Secondaire', type: 'school', lat: HOME.lat + 0.009, lng: HOME.lng - 0.007, radius: 200, color: '#38bdf8' },
  ];
  for (const f of fenceData) {
    const existing = await prisma.geoFence.findFirst({
      where: { householdId: household.id, name: f.name },
    });
    if (!existing) {
      await prisma.geoFence.create({
        data: {
          householdId: household.id,
          name: f.name,
          type: f.type,
          centerLat: f.lat,
          centerLng: f.lng,
          radiusMeters: f.radius,
          color: f.color,
          isActive: true,
        },
      });
      console.log('✓ GeoFence créé :', f.name);
    } else {
      console.log('✓ GeoFence existant :', f.name);
    }
  }

  /* Membres famille avec positions GPS */
  for (const m of MEMBERS) {
    const existing = await prisma.familyMember.findFirst({
      where: { householdId: household.id, name: m.name },
    });
    if (existing) {
      await prisma.familyMember.update({
        where: { id: existing.id },
        data: {
          lastKnownLat: m.dLat === null ? null : HOME.lat + m.dLat,
          lastKnownLng: m.dLng === null ? null : HOME.lng + m.dLng,
          lastKnownAt: m.dLat === null ? null : new Date(),
          lastKnownAccuracy: m.dLat === null ? null : 12,
          status: m.status,
          batteryLevel: m.battery,
          consentGiven: m.consent,
          consentGivenAt: m.consent ? new Date() : null,
          isActive: true,
        },
      });
      console.log('✓ Membre mis à jour :', m.name);
    } else {
      await prisma.familyMember.create({
        data: {
          householdId: household.id,
          name: m.name,
          role: m.role,
          avatarColor: m.color,
          trackingToken: 'v37-tracking-' + m.name.toLowerCase() + '-' + Math.random().toString(36).slice(2),
          scanQrToken: m.name === 'Awa' ? MEMBER_TOKEN : 'v37-' + m.name.toLowerCase() + '-token',
          isActive: true,
          consentGiven: m.consent,
          consentGivenAt: m.consent ? new Date() : null,
          lastKnownLat: m.dLat === null ? null : HOME.lat + m.dLat,
          lastKnownLng: m.dLng === null ? null : HOME.lng + m.dLng,
          lastKnownAt: m.dLat === null ? null : new Date(),
          lastKnownAccuracy: m.dLat === null ? null : 12,
          status: m.status,
          batteryLevel: m.battery,
        },
      });
      console.log('✓ Membre créé :', m.name);
    }
  }

  /* Membre Awa — token QR personnel V36 conservé */
  await prisma.familyMember.updateMany({
    where: { householdId: household.id, name: 'Awa' },
    data: { scanQrToken: MEMBER_TOKEN },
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

  /* Supermarché GPS du foyer (V35) — Auchan Dakar */
  const sm = await prisma.shopSupermarket.findFirst({
    where: { householdId: household.id, name: 'Auchan Dakar' },
  });
  if (!sm) {
    await prisma.shopSupermarket.create({
      data: {
        householdId: household.id,
        name: 'Auchan Dakar',
        lat: 14.7123,
        lng: -17.4589,
        address: 'Liberté 6, Dakar',
        isDefault: true,
      },
    });
    console.log('✓ Supermarché créé : Auchan Dakar (GPS)');
  } else {
    console.log('✓ Supermarché existant : Auchan Dakar');
  }

  console.log('SEED OK — LOGIN=' + LOGIN_EMAIL + ' / ' + LOGIN_PASSWORD + ' — MEMBER_TOKEN=' + MEMBER_TOKEN);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
