/* ═══════════════════════════════════════════════════════
   NEWS HEADLINES API — Flux RSS du foyer

   GET /api/news/headlines?sources=franceinfo,lemonde&limit=3
   → { success, headlines: [{ title, source, sourceId, publishedAt }] }

   Public (page scan sans session) + panneau réglages (bouton
   Tester). Cache mémoire 15 min partagé via news-service.
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { getCachedHeadlines, DEFAULT_NEWS_SOURCES } from '@/lib/news-service';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    const sourcesParam = searchParams.get('sources');
    const sources = sourcesParam
      ? sourcesParam.split(',').map((s) => s.trim()).filter(Boolean)
      : DEFAULT_NEWS_SOURCES;

    const limitParam = parseInt(searchParams.get('limit') || '8', 10);
    const limit = Math.min(Math.max(Number.isNaN(limitParam) ? 8 : limitParam, 1), 20);

    const headlines = await getCachedHeadlines(sources, limit);

    return NextResponse.json({
      success: true,
      headlines,
      count: headlines.length,
    });
  } catch (error) {
    console.error('[NEWS HEADLINES] GET error:', error);
    return NextResponse.json(
      { success: false, headlines: [], error: 'Erreur serveur' },
      { status: 500 },
    );
  }
}
