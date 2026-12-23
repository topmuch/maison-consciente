/* ═══════════════════════════════════════════════════════════════
   SEED TEST QR MAISON — foyer de démonstration pour tester :
   • le hub /maison/<maisonCode> avec onglets Maison/Admin
   • le portail propriétaire (QR personnel MQLS-)
   Idempotent : réutilise les entités existantes.
   ═══════════════════════════════════════════════════════════════ */
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";

const db = new PrismaClient();

const HOUSEHOLD_NAME = "Villa QRdomotik Almadies";
const OWNER_EMAIL = "proprietaire@villa-qrdomotik.test";
const OWNER_PASSWORD = "$2a$10$C6UzMDM.H6dfI/f/IKcEe.WbB8yBEQhqYy9vBOrbHiJ/xG1e4dP4S"; // hash quelconque — pas de login direct testé

async function main() {
  let household = await db.household.findFirst({ where: { name: HOUSEHOLD_NAME } });
  if (!household) {
    household = await db.household.create({
      data: {
        name: HOUSEHOLD_NAME,
        type: "house",
        templateSlug: "nexus-modern",
        subscriptionPlan: "premium",
        contactEmail: OWNER_EMAIL,
        contactPhone: "+221770000000",
        maisonCode: `maison-${randomUUID().replace(/-/g, "").slice(0, 8)}`,
      },
    });
    console.log("Household créé:", household.id, household.maisonCode);
  }

  /* Zones : Entrée → Salon → Chambre → Salle de bain (ordre canonique du hub) */
  const rooms: Array<[string, string, string]> = [
    ["Entrée", "door", "gold"],
    ["Salon", "sofa", "copper"],
    ["Chambre", "bed", "violet"],
    ["Salle de bain", "bath", "sky"],
  ];
  const zoneIds: Record<string, string> = {};
  for (const [name, icon, color] of rooms) {
    const existing = await db.zone.findFirst({ where: { householdId: household.id, name } });
    if (existing) {
      zoneIds[name] = existing.id;
      continue;
    }
    const z = await db.zone.create({
      data: {
        householdId: household.id,
        name,
        icon,
        color,
        qrCode: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID().replace(/-/g, "").slice(0, 6)}`,
      },
    });
    zoneIds[name] = z.id;
    console.log("Zone créée:", z.name, z.qrCode);
  }

  /* Compte User propriétaire + membre famille lié (QR personnel) */
  let user = await db.user.findFirst({ where: { email: OWNER_EMAIL } });
  if (!user) {
    user = await db.user.create({
      data: {
        email: OWNER_EMAIL,
        passwordHash: OWNER_PASSWORD,
        name: "Propriétaire",
        role: "owner",
        householdId: household.id,
      },
    });
    console.log("User owner créé:", user.id);
  }

  let member = await db.familyMember.findFirst({ where: { email: OWNER_EMAIL } });
  if (!member) {
    member = await db.familyMember.create({
      data: {
        householdId: household.id,
        userId: user.id,
        name: "Propriétaire",
        role: "Parent",
        email: OWNER_EMAIL,
        avatarColor: "#d4a853",
        isActive: true,
        trackingToken: `TRK-${randomUUID()}`,
        scanQrToken: `MQLS-${randomUUID()}`,
      },
    });
    console.log("FamilyMember owner créé avec token:", member.scanQrToken);
  } else if (!member.scanQrToken) {
    member = await db.familyMember.update({
      where: { id: member.id },
      data: { scanQrToken: `MQLS-${randomUUID()}` },
    });
    console.log("Token régénéré:", member.scanQrToken);
  }

  /* Membre non-owner pour tester le refus 403 */
  const guestEmail = "awa@villa-qrdomotik.test";
  let guest = await db.familyMember.findFirst({ where: { email: guestEmail } });
  if (!guest) {
    guest = await db.familyMember.create({
      data: {
        householdId: household.id,
        name: "Awa (membre simple)",
        trackingToken: `TRK-${randomUUID()}`,
        role: "Parent",
        email: guestEmail,
        avatarColor: "#8b5cf6",
        isActive: true,
        scanQrToken: `MQLS-${randomUUID()}`,
      },
    });
    console.log("Membre simple créé token:", guest.scanQrToken);
  }

  console.log("\n=== RÉCAP TEST ===");
  console.log("maisonCode:", household.maisonCode);
  console.log("owner token:", member.scanQrToken);
  console.log("guest token:", guest.scanQrToken);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
