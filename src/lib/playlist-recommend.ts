/* ═══════════════════════════════════════════════════════
   MAELLIS — Moteur de recommandations films (IA + règles)

   - "Quel film ce soir ?"  → 3 propositions basées sur l'historique
   - "Films similaires à X" → genre + acteurs
   - Playlist auto : filtres (genre, durée)
   Fallback 100 % règles si le LLM est indisponible.
   ═══════════════════════════════════════════════════════ */

import ZAI from 'z-ai-web-dev-sdk';
import { db, parseJson } from '@/core/db';

export interface Recommendation {
  mediaId: string;
  title: string;
  posterUrl: string | null;
  genre: string;
  year: number | null;
  durationSec: number;
  reason: string;
  score: number;
}

interface RecommendOptions {
  householdId: string;
  mode?: 'tonight' | 'similar' | 'auto';
  genre?: string;
  maxDurationMin?: number;
  similarToTitle?: string;
  limit?: number;
}

/* ── Score règles : genre aimé + jamais vu + durée raisonnable ── */
function scoreMedia(
  media: { id: string; genre: string; durationSec: number; year: number | null },
  watchedIds: Set<string>,
  favoriteGenres: string[]
): number {
  let score = 1;
  if (!watchedIds.has(media.id)) score += 3; // nouveauté
  if (favoriteGenres.some((g) => g && media.genre.toLowerCase().includes(g.toLowerCase())))
    score += 4; // genre aimé
  if (media.durationSec > 0 && media.durationSec < 7200) score += 1; // < 2h
  if (media.year && media.year >= 2000) score += 1;
  return score;
}

export async function recommendForHousehold(
  options: RecommendOptions
): Promise<{ recommendations: Recommendation[]; engine: 'ia' | 'regles' }> {
  const householdId = options.householdId;
  const limit = options.limit ?? 3;

  /* ── 1. Bibliothèque + historique du foyer ── */
  const [library, progress, playsGroups] = await Promise.all([
    db.mediaAsset.findMany({
      where: { householdId },
      select: {
        id: true,
        title: true,
        genre: true,
        year: true,
        durationSec: true,
        posterUrl: true,
        description: true,
        actors: true,
      },
    }),
    db.watchProgress.findMany({ where: { householdId }, select: { mediaId: true, positionSec: true } }),
    db.playlist.findMany({
      where: { householdId },
      select: { items: { select: { mediaId: true } } },
    }),
  ]);

  /* ── Genres préférés : médias terminés / en cours de lecture ── */
  const watchedIds = new Set(progress.map((p) => p.mediaId));
  const watchedMedia = library.filter((m) => watchedIds.has(m.id));
  const favoriteGenres: string[] = watchedMedia
    .map((m) => m.genre)
    .filter(Boolean)
    .map((g) => g.split(/[,/]/)[0].trim())
    .filter(Boolean);

  /* ── 2. Filtrage par options ── */
  let candidates = library.filter((m) => m.durationSec >= 0);
  if (options.maxDurationMin && Number.isFinite(options.maxDurationMin)) {
    candidates = candidates.filter(
      (m) => m.durationSec > 0 && m.durationSec <= options.maxDurationMin! * 60
    );
  }

  /* ── Mode "similar" : genre + acteurs du média de référence ── */
  if (options.mode === 'similar' && options.similarToTitle) {
    const ref = library.find((m) =>
      m.title.toLowerCase().includes(options.similarToTitle!.toLowerCase())
    );
    if (ref) {
      const refActors = parseJson<string[]>(ref.actors, []).map((a) => a.toLowerCase());
      const similar = candidates
        .filter((m) => m.id !== ref.id)
        .map((m) => {
          let s = 0;
          if (m.genre && ref.genre && m.genre.toLowerCase() === ref.genre.toLowerCase()) s += 5;
          const mActors = parseJson<string[]>(m.actors, []).map((a) => a.toLowerCase());
          if (mActors.some((a) => refActors.includes(a))) s += 4;
          return { ...m, _simScore: s };
        })
        .filter((m) => m._simScore > 0)
        .sort((a, b) => b._simScore - a._simScore);
      if (similar.length >= limit) {
        return {
          recommendations: similar.slice(0, limit).map(({ _simScore: score, ...m }) => ({
            mediaId: m.id,
            title: m.title,
            posterUrl: m.posterUrl,
            genre: m.genre,
            year: m.year,
            durationSec: m.durationSec,
            score,
            reason:
              score >= 5
                ? `Même univers que « ${ref.title} » — genre ${ref.genre || 'proche'}.`
                : `Avec des acteurs de « ${ref.title} ».`,
          })),
          engine: 'regles',
        };
      }
    }
  }

  if (candidates.length === 0) return { recommendations: [], engine: 'regles' };

  /* ── 3. Essai IA (LLM backend) ── */
  try {
    const zai = await ZAI.create();
    const watchedTitles = watchedMedia.map((m) => m.title).slice(0, 15);
    const candidatesList = candidates.slice(0, 24).map((m) => ({
      id: m.id,
      titre: m.title,
      genre: m.genre || 'inconnu',
      annee: m.year,
      duree_min: Math.round(m.durationSec / 60) || null,
      resume: (m.description || '').slice(0, 120) || undefined,
    }));

    const modeLabel =
      options.mode === 'similar'
        ? `La famille a aimé « ${options.similarToTitle} ». Propose des films du même style.`
        : 'Choisis pour une soirée en famille ce soir.';

    const prompt = `Tu es Maellis, l'assistant du foyer. À partir de cette bibliothèque de films :
${JSON.stringify(candidatesList)}

Déjà vus par la famille : ${JSON.stringify(watchedTitles)}
Genres préférés (historique) : ${JSON.stringify(favoriteGenres)}
${modeLabel}
${options.genre && options.genre !== 'all' ? `Contrainte : genre "${options.genre}".` : ''}

Réponds UNIQUEMENT en JSON valide :
{"picks":[{"id":"…","raison":"une phrase courte en français expliquant pourquoi ce film ce soir"}]}
Exactement ${limit} picks, IDs tirés de la liste, films jamais vus en priorité.`;

    const completion = await zai.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      thinking: { type: 'disabled' },
    });

    const text = completion.choices?.[0]?.message?.content || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { picks?: { id: string; raison?: string }[] };
      const picks = (parsed.picks || [])
        .filter((p) => p.id && candidates.some((c) => c.id === p.id))
        .slice(0, limit);

      if (picks.length > 0) {
        return {
          recommendations: picks.map((p) => {
            const m = candidates.find((c) => c.id === p.id)!;
            return {
              mediaId: m.id,
              title: m.title,
              posterUrl: m.posterUrl,
              genre: m.genre,
              year: m.year,
              durationSec: m.durationSec,
              reason: (p.raison || 'Un bon choix pour ce soir.').slice(0, 180),
              score: 10,
            };
          }),
          engine: 'ia',
        };
      }
    }
  } catch {
    // LLM indisponible → fallback règles
  }

  /* ── 4. Fallback règles ── */
  const scored = candidates
    .map((m) => ({
      ...m,
      score: scoreMedia(m, watchedIds, favoriteGenres),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    recommendations: scored.map((m) => ({
      mediaId: m.id,
      title: m.title,
      posterUrl: m.posterUrl,
      genre: m.genre,
      year: m.year,
      durationSec: m.durationSec,
      reason: watchedIds.has(m.id)
        ? `Déjà apprécié dans la famille — parfait pour revoir.`
        : favoriteGenres.some((g) => m.genre.toLowerCase().includes(g.toLowerCase()))
          ? `Dans vos genres préférés (${m.genre || 'varié'}) et jamais vu.`
          : `Nouveauté de la bibliothèque, ${m.durationSec < 7200 ? 'durée idéale' : 'à découvrir'}.`,
      score: m.score,
    })),
    engine: 'regles',
  };
}
