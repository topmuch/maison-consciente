'use client';

/* ═══════════════════════════════════════════════════════════════
   YOUTUBE SHOWCASE — Interface « Netflix » sur les pages de scan

   Alimentée par le module YouTube du dashboard :
   - Onglets Vidéos / Musique (uniquement s'ils ont du contenu)
   - Rail de rubriques avec images de présentation
   - Rangées horizontales d'affiches par rubrique
   - Clic sur une affiche → lecture immédiate dans un lecteur
     plein écran (embed youtube-nocookie, autoplay)
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Clapperboard, Film, Music, Play, X } from 'lucide-react';

export interface ScanYouTubeItem {
  id: string;
  title: string;
  url: string;
  youtubeId: string | null;
  thumbnail: string | null;
}

export interface ScanYouTubeCategory {
  id: string;
  title: string;
  imageUrl: string | null;
  fallbackThumbnail: string | null;
  items: ScanYouTubeItem[];
}

export interface ScanYouTubeData {
  video: ScanYouTubeCategory[];
  music: ScanYouTubeCategory[];
}

/* ── Affiche d'un contenu (miniature réelle + titre) ── */
function ItemPoster({
  item,
  onPlay,
  accent,
  wide,
}: {
  item: ScanYouTubeItem;
  onPlay: (item: ScanYouTubeItem) => void;
  accent: string;
  wide?: boolean;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      onClick={() => onPlay(item)}
      className={`group relative shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black/40 text-left shadow-lg ${wide ? 'w-full' : 'w-40'}`}
      aria-label={`Lire ${item.title}`}
    >
      <div className="relative aspect-video w-full">
        {item.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.thumbnail}
            alt={item.title}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ background: `linear-gradient(135deg, ${accent}33, rgba(0,0,0,0.6))` }}
          >
            <Film className="h-7 w-7 text-white/40" />
          </div>
        )}
        {/* Voile titre */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2 pt-6">
          <p className="line-clamp-2 text-[11px] font-semibold leading-snug text-white">
            {item.title}
          </p>
        </div>
        {/* Bouton lecture */}
        <div
          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full opacity-90 transition-transform group-hover:scale-110"
          style={{ background: `${accent}dd`, boxShadow: `0 0 14px ${accent}66` }}
        >
          <Play className="h-3.5 w-3.5 fill-current text-black" />
        </div>
      </div>
    </motion.button>
  );
}

/* ── Affiche d'une rubrique ── */
function CategoryPoster({
  category,
  accent,
  onOpen,
}: {
  category: ScanYouTubeCategory;
  accent: string;
  onOpen: (id: string) => void;
}) {
  const image = category.imageUrl || category.fallbackThumbnail;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      onClick={() => onOpen(category.id)}
      className="group relative w-44 shrink-0 overflow-hidden rounded-xl border border-white/10 text-left shadow-lg"
      aria-label={`Ouvrir la rubrique ${category.title}`}
    >
      <div className="relative aspect-video w-full">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={category.title}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ background: `linear-gradient(135deg, ${accent}44, rgba(0,0,0,0.65))` }}
          >
            <Film className="h-8 w-8 text-white/50" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-2 pt-7">
          <p className="text-xs font-bold text-white">{category.title}</p>
          <p className="text-[10px] text-white/60">
            {category.items.length} contenu{category.items.length > 1 ? 's' : ''}
          </p>
        </div>
      </div>
    </motion.button>
  );
}

export function YouTubeShowcaseCard({
  accent,
  data,
  delay,
}: {
  accent: string;
  data: ScanYouTubeData;
  delay?: number;
}) {
  const [tab, setTab] = useState<'video' | 'music'>(data.video.length > 0 ? 'video' : 'music');
  const [openCategoryId, setOpenCategoryId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<ScanYouTubeItem | null>(null);

  const categories = data[tab];
  const openCategory = useMemo(
    () => categories.find((c) => c.id === openCategoryId) || null,
    [categories, openCategoryId],
  );

  /* Échap. pour refermer lecteur / rubrique */
  useEffect(() => {
    if (!playing && !openCategory) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (playing) setPlaying(null);
        else setOpenCategoryId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, openCategory]);

  const switchTab = (next: 'video' | 'music') => {
    setTab(next);
    setOpenCategoryId(null);
  };

  const otherTab: 'video' | 'music' | null = tab === 'video' ? (data.music.length ? 'music' : null) : data.video.length ? 'video' : null;
  const kindLabel = tab === 'video' ? 'Vidéos' : 'Musiques';
  const emptyOther = tab === 'video' ? data.music.length === 0 : data.video.length === 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45 }}
      className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
    >
      {/* En-tête + onglets */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clapperboard className="h-4 w-4" style={{ color: accent }} />
          <p className="text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
            Divertissement
          </p>
        </div>
        {!emptyOther && otherTab && (
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/30 p-1">
            <button
              type="button"
              onClick={() => switchTab('video')}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === 'video' ? 'text-black' : 'text-white/60 hover:text-white'
              }`}
              style={tab === 'video' ? { background: accent } : undefined}
            >
              <Film className="h-3 w-3" />
              Vidéos
            </button>
            <button
              type="button"
              onClick={() => switchTab('music')}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === 'music' ? 'text-black' : 'text-white/60 hover:text-white'
              }`}
              style={tab === 'music' ? { background: accent } : undefined}
            >
              <Music className="h-3 w-3" />
              Musique
            </button>
          </div>
        )}
      </div>

      {openCategory ? (
        /* ── Vue rubrique : toutes les affiches de l'univers ── */
        <div>
          <button
            type="button"
            onClick={() => setOpenCategoryId(null)}
            className="mb-3 flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/10"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Toutes les rubriques
          </button>
          <div className="relative mb-4 overflow-hidden rounded-2xl border border-white/10">
            <div className="relative aspect-[2.4/1] w-full">
              {openCategory.imageUrl || openCategory.fallbackThumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={(openCategory.imageUrl || openCategory.fallbackThumbnail) as string}
                  alt={openCategory.title}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div
                  className="absolute inset-0"
                  style={{ background: `linear-gradient(135deg, ${accent}44, rgba(0,0,0,0.6))` }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3">
                <p className="text-lg font-bold text-white" style={{ textShadow: '0 1px 8px rgba(0,0,0,0.6)' }}>
                  {openCategory.title}
                </p>
                <p className="text-[11px] text-white/70">
                  {openCategory.items.length} {kindLabel.toLowerCase().slice(0, -1)}
                  {openCategory.items.length > 1 ? 's' : ''} dans cette rubrique
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {openCategory.items.map((item) => (
              <ItemPoster key={item.id} item={item} onPlay={setPlaying} accent={accent} wide />
            ))}
          </div>
        </div>
      ) : (
        /* ── Vue parcours : rail des rubriques + rangées par rubrique ── */
        <div className="flex flex-col gap-4">
          {/* Rail des rubriques */}
          <div className="-mx-1 px-1">
            <p className="mb-2 text-xs font-semibold text-white/75">Rubriques</p>
            <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((cat) => (
                <CategoryPoster key={cat.id} category={cat} accent={accent} onOpen={setOpenCategoryId} />
              ))}
            </div>
          </div>

          {/* Rangée d'affiches par rubrique */}
          {categories.map((cat) => (
            <div key={cat.id} className="-mx-1 px-1">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-white/75">{cat.title}</p>
                <button
                  type="button"
                  onClick={() => setOpenCategoryId(cat.id)}
                  className="text-[11px] font-medium transition-colors"
                  style={{ color: accent }}
                >
                  Tout voir ›
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {cat.items.map((item) => (
                  <ItemPoster key={item.id} item={item} onPlay={setPlaying} accent={accent} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Lecteur plein écran (lecture directe au clic) ── */}
      <AnimatePresence>
        {playing && (
          <motion.div
            key="player"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm"
            onClick={() => setPlaying(null)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className="w-full max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <p className="truncate text-sm font-semibold text-white">{playing.title}</p>
                <button
                  type="button"
                  onClick={() => setPlaying(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
                  aria-label="Fermer le lecteur"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {playing.youtubeId ? (
                <div className="overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${playing.youtubeId}?rel=0&autoplay=1`}
                    title={playing.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    className="aspect-video w-full"
                  />
                </div>
              ) : (
                <a
                  href={playing.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex aspect-video w-full items-center justify-center rounded-2xl border border-white/15 text-sm font-medium"
                  style={{ background: `${accent}18`, color: accent }}
                >
                  Ouvrir le contenu sur YouTube ›
                </a>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
