/* Données de test : rappels santé, activités, config femme de ménage */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const household = await prisma.household.findFirst();
  if (!household) throw new Error('Aucun foyer (lancez seed-demo)');

  // ── Rappels santé (QR Salon → onglet Santé) ──
  const remCount = await prisma.reminder.count({ where: { householdId: household.id } });
  if (remCount === 0) {
    await prisma.reminder.createMany({
      data: [
        { householdId: household.id, text: 'Prendre Doliprane 1000mg', triggerAt: new Date(Date.now() + 2 * 3600e3), type: 'medication', isRecurring: true },
        { householdId: household.id, text: 'Rendez-vous cardiologue', triggerAt: new Date(Date.now() + 26 * 3600e3), type: 'appointment', isRecurring: false },
      ],
    });
  }

  // ── Activités (QR Salon → onglet Activités) ──
  const count = await prisma.activity.count({ where: { householdId: household.id } });
  if (count === 0) {
    await prisma.activity.createMany({
      data: [
        {
          householdId: household.id,
          title: 'Plage de Yoff — coucher de soleil',
          category: 'Nature',
          description: 'Belle balade en bord de mer, poisson grillé sur place.',
          distance: 'À 15 min en voiture',
          isPartner: true,
          whatsappNumber: '+221770000000',
          priceHint: 'Gratuit',
          hoursHint: '17h-20h conseillé',
          address: 'Yoff Plage, Dakar',
        },
        {
          householdId: household.id,
          title: 'Musée des Civilisations Noires',
          category: 'Culture',
          description: 'Expositions permanentes et temporaires.',
          distance: 'À 20 min en voiture',
          isPartner: false,
          priceHint: '~5000 F',
          address: 'Sow Square, Dakar',
        },
      ],
    });
  }

  // ── Config femme de ménage (portail /menage/…) ──
  let cfg = await prisma.housekeeperConfig.findUnique({ where: { householdId: household.id } });
  if (!cfg) {
    cfg = await prisma.housekeeperConfig.create({
      data: {
        householdId: household.id,
        qrSlug: 'menage-demo',
        housekeeperName: 'Fatou',
        contactName: 'Ousmane',
        contactPhone: '+221770000001',
        contactWhatsapp: '+221770000001',
        dailyNotes: JSON.stringify([
          "Changer les draps de la chambre 2 aujourd'hui",
          "Nettoyer l'intérieur du frigo",
          'Ne pas toucher au bureau',
        ]),
        checklist: JSON.stringify({
          "entrée_salon": ['Balayer / aspirer', 'Serpillière', 'Poussière sur les meubles / TV', 'Vitres si besoin', 'Vider les poubelles'],
          chambre: ['Faire le lit (changer les draps si indiqué)', 'Aérer la chambre', 'Ranger / essuyer les surfaces', 'Sols'],
          salle_de_bain: ['Lavabo', 'Douche / baignoire', 'Miroir', 'Toilettes', 'Remplacer les serviettes', 'Remettre papier toilette et savon'],
          cuisine: ['Plan de travail', 'Évier', 'Cuisinière / plaque', 'Extérieur des placards', 'Poubelle et tri', 'Sol'],
        }),
        supplies: JSON.stringify({
          equipment: 'Balai et serpillière : placard du couloir · Chiffons microfibres : tiroir de la cuisine · Aspirateur : entrée du garage',
          productSheets: [
            { icon: '🔵', title: 'Spray bleu', text: 'Vitres et miroirs uniquement' },
            { icon: '⛔', title: "Pas d'eau de javel", text: "Ni sur le marbre, ni sur l'inox" },
            { icon: '🟤', title: 'Produit bois', text: 'Uniquement sur la table du salon' },
          ],
          colorCodes: [
            { color: 'Rouge', usage: 'Toilettes' },
            { color: 'Bleu', usage: 'Vitres' },
            { color: 'Jaune', usage: 'Cuisine' },
          ],
        }),
        stockItems: JSON.stringify(['Lessive', 'Eau de javel', 'Sacs poubelle', 'Papier toilette', 'Liquide vaisselle']),
        departure: JSON.stringify(['Fenêtres fermées', 'Climatisation éteinte', 'Lumières éteintes', 'Gaz fermé', 'Porte bien verrouillée']),
      },
    });
  }
  console.log('Config ménage :', cfg.qrSlug);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
