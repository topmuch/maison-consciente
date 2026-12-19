/* ═══════════════════════════════════════════════════════════════
   SEED — Détection Famille par QR + Menu de la semaine
   Usage : bun run scripts/seed-family.ts
   Idempotent : met à jour patterns/menu, régénère l'historique.
   ═══════════════════════════════════════════════════════════════ */

import { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";

const db = new PrismaClient();

const HOUSEHOLD_NAME = "Maison Maellis";

const MENU: { dayOfWeek: number; mealType: "lunch" | "dinner"; dishName: string; mealTime: string; notes?: string }[] = [
  { dayOfWeek: 0, mealType: "lunch", dishName: "Thiéboudienne", mealTime: "13:00" },
  { dayOfWeek: 0, mealType: "dinner", dishName: "Poulet Frites", mealTime: "20:00", notes: "Le plat préféré de la famille" },
  { dayOfWeek: 1, mealType: "lunch", dishName: "Riz au poisson", mealTime: "12:30" },
  { dayOfWeek: 1, mealType: "dinner", dishName: "Yassa poulet", mealTime: "20:00" },
  { dayOfWeek: 2, mealType: "lunch", dishName: "Mafé bœuf", mealTime: "12:30" },
  { dayOfWeek: 2, mealType: "dinner", dishName: "Filet de tilapia au four", mealTime: "20:00" },
  { dayOfWeek: 3, mealType: "lunch", dishName: "Riz au poisson", mealTime: "12:30" },
  { dayOfWeek: 3, mealType: "dinner", dishName: "Pizza maison", mealTime: "20:00", notes: "spécial Léa — smoothie fraise en dessert" },
  { dayOfWeek: 4, mealType: "lunch", dishName: "Yassa poulet", mealTime: "12:30" },
  { dayOfWeek: 4, mealType: "dinner", dishName: "Thiéboudienne", mealTime: "20:00" },
  { dayOfWeek: 5, mealType: "lunch", dishName: "Poulet Frites", mealTime: "12:30" },
  { dayOfWeek: 5, mealType: "dinner", dishName: "Riz au poisson", mealTime: "20:00" },
  { dayOfWeek: 6, mealType: "lunch", dishName: "Ceebu yap", mealTime: "13:00" },
  { dayOfWeek: 6, mealType: "dinner", dishName: "Burger maison", mealTime: "20:30" },
];

function rand(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function dayAt(daysAgo: number, hour: number, minute: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, rand(0, 59), 0);
  return d;
}

async function main() {
  const household = await db.household.findFirst({
    where: { name: HOUSEHOLD_NAME },
    select: { id: true, name: true },
  });
  if (!household) {
    console.error(`Foyer "${HOUSEHOLD_NAME}" introuvable — lance d'abord le seed principal.`);
    process.exit(1);
  }
  const householdId = household.id;
  console.log(`Foyer : ${household.name} (${householdId})`);

  const zones = await db.zone.findMany({
    where: { householdId },
    select: { id: true, name: true },
  });
  const zoneByName = new Map(zones.map((z) => [z.name, z.id]));
  console.log(`Zones : ${zones.map((z) => z.name).join(", ")}`);

  const members = await db.familyMember.findMany({
    where: { householdId },
    select: { id: true, name: true },
  });
  const memberByName = new Map(members.map((m) => [m.name, m.id]));

  /* ── 1. Patterns + seuils + QR personnels ── */
  const memberConfigs: {
    name: string;
    typicalPatterns: string;
    alertThresholds: string;
  }[] = [
    {
      name: "Ousmane",
      typicalPatterns: JSON.stringify({
        weekdays: { returnHome: "19:45", leaveHome: "08:15" },
        weekends: { returnHome: null, leaveHome: null },
        frequentRooms: ["Salon", "Bureau"],
        scanFrequency: 4.2,
      }),
      alertThresholds: JSON.stringify({ lateReturnMin: 120, noScanHours: 3, noCheckInHours: 24 }),
    },
    {
      name: "Aminata",
      typicalPatterns: JSON.stringify({
        weekdays: { returnHome: "18:30", leaveHome: "08:00" },
        weekends: { returnHome: "12:00", leaveHome: null },
        frequentRooms: ["Cuisine", "Salon"],
        scanFrequency: 5.1,
      }),
      alertThresholds: JSON.stringify({ lateReturnMin: 90, noScanHours: 3, noCheckInHours: 24 }),
    },
    {
      name: "Léa",
      typicalPatterns: JSON.stringify({
        weekdays: { returnHome: "17:15", leaveHome: "08:00" },
        weekends: { returnHome: "12:30", leaveHome: null },
        frequentRooms: ["Chambre", "Salon"],
        scanFrequency: 3.8,
      }),
      alertThresholds: JSON.stringify({
        lateReturnMin: 60,
        noScanHours: 4,
        noCheckInHours: 24,
        childCheckInBy: "17:30",
      }),
    },
  ];

  for (const cfg of memberConfigs) {
    const id = memberByName.get(cfg.name);
    if (!id) {
      console.warn(`Membre ${cfg.name} introuvable — ignoré`);
      continue;
    }
    const existing = await db.familyMember.findUnique({ where: { id }, select: { scanQrToken: true } });
    await db.familyMember.update({
      where: { id },
      data: {
        typicalPatterns: cfg.typicalPatterns,
        alertThresholds: cfg.alertThresholds,
        ...(existing?.scanQrToken ? {} : { scanQrToken: `MQLS-${randomUUID()}` }),
      },
    });
    console.log(`  ${cfg.name} : patterns + seuils configurés`);
  }

  /* ── 2. Menu de la semaine ── */
  for (const slot of MENU) {
    await db.weeklyMenu.upsert({
      where: {
        householdId_dayOfWeek_mealType: {
          householdId,
          dayOfWeek: slot.dayOfWeek,
          mealType: slot.mealType,
        },
      },
      create: {
        householdId,
        dayOfWeek: slot.dayOfWeek,
        mealType: slot.mealType,
        dishName: slot.dishName,
        mealTime: slot.mealTime,
        notes: slot.notes ?? null,
      },
      update: {
        dishName: slot.dishName,
        mealTime: slot.mealTime,
        notes: slot.notes ?? null,
      },
    });
  }
  console.log(`Menu de la semaine : ${MENU.length} créneaux`);

  /* ── 3. Historique de scans (14 jours, distribution réaliste) ── */
  await db.memberScan.deleteMany({ where: { householdId } });

  const plans: Record<
    string,
    { zones: string[]; weekdayHour: number; weekendHour: number; scansPerDay: number }
  > = {
    Ousmane: { zones: ["Entrée", "Salon", "Salon", "Cuisine"], weekdayHour: 19, weekendHour: 11, scansPerDay: 4 },
    Aminata: { zones: ["Entrée", "Cuisine", "Salon", "Cuisine"], weekdayHour: 18, weekendHour: 10, scansPerDay: 4 },
    Léa: { zones: ["Entrée", "Chambre", "Salon"], weekdayHour: 17, weekendHour: 12, scansPerDay: 3 },
  };

  const now = new Date();
  const todayDay = now.getDay();
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60000);

  let inserted = 0;
  for (const [name, plan] of Object.entries(plans)) {
    const memberId = memberByName.get(name);
    if (!memberId) continue;

    // ── Aujourd'hui : Aminata présente (25 min), Ousmane présent (90 min), Léa absente (5 h)
    const todayOffsets: Record<string, number> = {
      Aminata: 25,
      Ousmane: 90,
      Léa: 300,
    };
    const offset = todayOffsets[name] ?? 120;
    const lastZone = plan.zones[1] ?? "Salon";
    const lastZoneId = zoneByName.get(lastZone);
    if (lastZoneId) {
      await db.memberScan.create({
        data: {
          householdId,
          memberId,
          zoneId: lastZoneId,
          source: "avatar",
          message: "",
          status: "home",
          createdAt: minutesAgo(offset),
        },
      });
      inserted++;
    }

    // ── Historique des 14 derniers jours (aujourd'hui exclu)
    for (let daysAgo = 1; daysAgo <= 14; daysAgo++) {
      const day = new Date(now);
      day.setDate(day.getDate() - daysAgo);
      const isWeekend = day.getDay() === 0 || day.getDay() === 6;
      const baseHour = isWeekend ? plan.weekendHour : plan.weekdayHour;

      const scanCount = rand(Math.max(1, plan.scansPerDay - 1), plan.scansPerDay + 1);
      for (let s = 0; s < scanCount; s++) {
        const zoneName = plan.zones[s % plan.zones.length];
        const zoneId = zoneByName.get(zoneName);
        if (!zoneId) continue;
        const hour = s === 0 ? baseHour : baseHour + s * rand(1, 2);
        if (hour > 23) continue;
        await db.memberScan.create({
          data: {
            householdId,
            memberId,
            zoneId,
            source: s === 0 ? "qr_personnel" : "avatar",
            message: "",
            status: "home",
            createdAt: dayAt(daysAgo, hour, rand(0, 59)),
          },
        });
        inserted++;
      }
    }
  }
  console.log(`Scans d'historique créés : ${inserted} (14 jours + aujourd'hui)`);

  console.log("\n✅ Seed famille terminé — membres, menu et historique prêts.");
  await db.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await db.$disconnect();
  process.exit(1);
});
