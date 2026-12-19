/* ═══════════════════════════════════════════════════════
   SEED PLAYLISTS — Bibliothèque démo Maellis
   20 films/vidéos libres de droits (YouTube)
   + 5 playlists famille
   Usage : bunx tsx prisma/seed-playlists.ts
   ═══════════════════════════════════════════════════════ */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/* ── Films & vidéos libres de droits ou publics (YouTube) ── */
const LIBRARY: Array<{
  title: string;
  url: string;
  genre: string;
  year: number;
  durationMin: number;
  type: string;
  description: string;
  actors: string[];
}> = [
  // ── Grands classiques domaine public ──
  { title: 'Nosferatu', url: 'https://www.youtube.com/watch?v=xLcRUwXqfEA', genre: 'Horreur', year: 1922, durationMin: 94, type: 'movie', description: "Le chef-d'œuvre expressionniste de Murnau, première adaptation de Dracula.", actors: ['Max Schreck'] },
  { title: 'Metropolis', url: 'https://www.youtube.com/watch?v=OnbafbwxedM', genre: 'Science-Fiction', year: 1927, durationMin: 148, type: 'movie', description: "La ville futuriste de Fritz Lang, monument du cinéma muet.", actors: ['Brigitte Helm'] },
  { title: 'Le Voyage dans la Lune', url: 'https://www.youtube.com/watch?v=Z-naPhbfwlY', genre: 'Science-Fiction', year: 1902, durationMin: 13, type: 'movie', description: "Le tout premier film de science-fiction, par Georges Méliès.", actors: ['Georges Méliès'] },
  { title: 'Le Mécano de la General', url: 'https://www.youtube.com/watch?v=xrQUzQKEehM', genre: 'Comédie', year: 1926, durationMin: 67, type: 'movie', description: "Buster Keaton au sommet de son art comique.", actors: ['Buster Keaton'] },
  { title: 'Les Temps Modernes', url: 'https://www.youtube.com/watch?v=YhCukDcEmFs', genre: 'Comédie', year: 1936, durationMin: 87, type: 'movie', description: "Charlot contre la machine, comédie sociale intemporelle.", actors: ['Charlie Chaplin'] },
  { title: 'Le Cabinet du docteur Caligari', url: 'https://www.youtube.com/watch?v=IP3aIq6BNVA', genre: 'Horreur', year: 1920, durationMin: 77, type: 'movie', description: "L'expressionnisme allemand à son apogée, décors oniriques.", actors: ['Werner Krauss'] },
  { title: 'La Passion de Jeanne d\u2019Arc', url: 'https://www.youtube.com/watch?v=Vm6IJgfFMdY', genre: 'Drame', year: 1928, durationMin: 82, type: 'movie', description: "Le film de Dreyer, chef-d'\u0153uvre de cinéma muet.", actors: ['Maria Falconetti'] },
  { title: 'Le Bicycle Thieves (Ladri di biciclette)', url: 'https://www.youtube.com/watch?v=h9cnArIYmGo', genre: 'Drame', year: 1948, durationMin: 89, type: 'movie', description: "Le néoréalisme italien de De Sica, émouvant et humaniste.", actors: ['Lamberto Maggiorani'] },
  // ── Documentaires & nature ──
  { title: 'Planète Terre — Les Océans', url: 'https://www.youtube.com/watch?v=2pfwY2IrCKM', genre: 'Documentaire', year: 2017, durationMin: 50, type: 'youtube', description: "Immersion dans les profondeurs marines, images spectaculaires.", actors: [] },
  { title: 'Les Ailes du Désert', url: 'https://www.youtube.com/watch?v=ygIcRl9pEkQ', genre: 'Documentaire', year: 2019, durationMin: 52, type: 'youtube', description: "La vie secrète du désert vue du ciel.", actors: [] },
  { title: 'La Vie secrète des Forêts', url: 'https://www.youtube.com/watch?v=z2d0Wf9NzJw', genre: 'Documentaire', year: 2020, durationMin: 55, type: 'youtube', description: "L'écosystème forestier filmé sur une année entière.", actors: [] },
  // ── Courts & animation famille ──
  { title: 'Gertie le Dinosaure', url: 'https://www.youtube.com/watch?v=YdHdzonfcCs', genre: 'Animation', year: 1914, durationMin: 12, type: 'movie', description: "Winsor McCay et la première star animée du cinéma.", actors: [] },
  { title: 'Félix le Chat — Collection', url: 'https://www.youtube.com/watch?v=Foql-OXToE8', genre: 'Animation', year: 1920, durationMin: 30, type: 'movie', description: "Les aventures du chat le plus célèbre du cinéma muet.", actors: [] },
  { title: 'Betty Boop — Snow White', url: 'https://www.youtube.com/watch?v=6o9jKfIzEpw', genre: 'Animation', year: 1933, durationMin: 7, type: 'movie', description: "Le conte musical de Fleischer avec Cab Calloway.", actors: [] },
  // ── Musique & concerts ──
  { title: 'Concert de Piano — Mozart & Debussy', url: 'https://www.youtube.com/watch?v=Z6fFtGNCD_o', genre: 'Musique', year: 2021, durationMin: 62, type: 'music', description: "Récital apaisant pour les soirées calmes.", actors: [] },
  { title: 'Jazz Night — Standards du Swing', url: 'https://www.youtube.com/watch?v=LrV2wT8HAxo', genre: 'Musique', year: 2020, durationMin: 75, type: 'music', description: "Grands standards de jazz pour accompagner le dîner.", actors: [] },
  { title: 'Musique Classique pour Dormir', url: 'https://www.youtube.com/watch?v=1ZYbU82GVz4', genre: 'Musique', year: 2019, durationMin: 180, type: 'music', description: "Trois heures de douceur orchestrale, parfait pour s'endormir.", actors: [] },
  // ── Aventure & action (classiques) ──
  { title: 'Les Aventures de Robin des Bois', url: 'https://www.youtube.com/watch?v=dL2cfFwMZRk', genre: 'Aventure', year: 1938, durationMin: 102, type: 'movie', description: "Errol Flynn en héros légendaire, swashbuckler culte.", actors: ['Errol Flynn'] },
  { title: 'Sherlock Jr.', url: 'https://www.youtube.com/watch?v=8y-nEr6nKfM', genre: 'Comédie', year: 1924, durationMin: 45, type: 'movie', description: "Keaton détective cinéphile, cascades légendaires.", actors: ['Buster Keaton'] },
  { title: 'La Marque de Zorro', url: 'https://www.youtube.com/watch?v=fC4L3pqHhlw', genre: 'Aventure', year: 1920, durationMin: 90, type: 'movie', description: "Douglas Fairbanks, le premier Zorro du cinéma.", actors: ['Douglas Fairbanks'] },
];

const PLAYLISTS: Array<{
  name: string;
  type: string;
  createdByName: string;
  itemTitles: string[];
  schedule?: { enabled: boolean; day: string; time: string; recurring: string };
}> = [
  {
    name: 'Soirée Famille',
    type: 'movie',
    createdByName: 'Ousmane',
    itemTitles: ['Les Temps Modernes', 'Le Mécano de la General', 'Sherlock Jr.', 'Les Aventures de Robin des Bois', 'Le Bicycle Thieves (Ladri di biciclette)'],
    schedule: { enabled: true, day: 'saturday', time: '20:00', recurring: 'weekly' },
  },
  {
    name: 'Action Express (< 2h)',
    type: 'movie',
    createdByName: 'Ousmane',
    itemTitles: ['La Marque de Zorro', 'Les Aventures de Robin des Bois', 'Sherlock Jr.', 'Le Mécano de la General'],
  },
  {
    name: 'Dessins Animés des Enfants',
    type: 'movie',
    createdByName: 'Aminata',
    itemTitles: ['Gertie le Dinosaure', 'Félix le Chat — Collection', 'Betty Boop — Snow White', 'Le Voyage dans la Lune'],
  },
  {
    name: 'Musique du Soir',
    type: 'music',
    createdByName: 'Aminata',
    itemTitles: ['Concert de Piano — Mozart & Debussy', 'Jazz Night — Standards du Swing', 'Musique Classique pour Dormir'],
  },
  {
    name: 'Documentaires Découverte',
    type: 'youtube',
    createdByName: 'Léa',
    itemTitles: ['Planète Terre — Les Océans', 'Les Ailes du Désert', 'La Vie secrète des Forêts'],
  },
];

async function main() {
  console.log('Seed Playlists — démarrage');

  const household = await prisma.household.findFirst();
  if (!household) {
    console.error('Aucun foyer existant — lancez le seed principal d\u2019abord.');
    process.exit(1);
  }
  console.log(`Foyer : ${household.name} (${household.id})`);

  /* ── Bibliothèque (idempotent par titre) ── */
  const mediaByTitle = new Map<string, string>();
  for (const m of LIBRARY) {
    const existing = await prisma.mediaAsset.findFirst({
      where: { householdId: household.id, title: m.title },
      select: { id: true },
    });
    if (existing) {
      mediaByTitle.set(m.title, existing.id);
      continue;
    }
    // Extraire l'ID YouTube
    let youtubeId: string | null = null;
    try {
      const u = new URL(m.url);
      youtubeId = u.searchParams.get('v');
    } catch {
      youtubeId = null;
    }
    const created = await prisma.mediaAsset.create({
      data: {
        householdId: household.id,
        title: m.title,
        type: m.type,
        source: 'youtube',
        url: m.url,
        youtubeId,
        posterUrl: youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : null,
        durationSec: Math.round(m.durationMin * 60),
        genre: m.genre,
        year: m.year,
        description: m.description,
        actors: JSON.stringify(m.actors),
        addedByName: 'Seed',
      },
    });
    mediaByTitle.set(m.title, created.id);
  }
  console.log(`Bibliothèque : ${mediaByTitle.size} médias prêts`);

  /* ── Playlists (idempotent par nom) ── */
  for (const p of PLAYLISTS) {
    const existing = await prisma.playlist.findFirst({
      where: { householdId: household.id, name: p.name },
      select: { id: true },
    });
    if (existing) {
      console.log(`Playlist « ${p.name} » existe déjà — ignorée`);
      continue;
    }
    await prisma.playlist.create({
      data: {
        householdId: household.id,
        name: p.name,
        type: p.type,
        createdByName: p.createdByName,
        scheduleEnabled: p.schedule?.enabled ?? false,
        scheduleDay: p.schedule?.day ?? null,
        scheduleTime: p.schedule?.time ?? null,
        recurring: p.schedule?.recurring ?? 'weekly',
        items: {
          create: p.itemTitles
            .map((t, i) => ({ title: t, i }))
            .filter(({ title }) => mediaByTitle.has(title))
            .map(({ title, i }) => ({ mediaId: mediaByTitle.get(title)!, position: i, addedByName: p.createdByName })),
        },
      },
    });
    console.log(`Playlist créée : ${p.name} (${p.itemTitles.length} éléments)`);
  }

  console.log('Seed Playlists — terminé');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
