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

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Film, Music, Play, Radio as RadioIcon, Star, X } from 'lucide-react';
import { RadioStationGrid, type RadioStationData } from '@/components/scan/portal-widgets';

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

/* ── Favoris YouTube (stockés sur l'appareil — tablette familiale) ── */
const FAV_KEY = 'maellis-yt-favorites';

function loadFavorites(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/* ── Rail horizontal avec flèches de navigation ‹ › ── */
function Rail({ children, accent }: { children: React.ReactNode; accent: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) =>
    ref.current?.scrollBy({ left: dir * 340, behavior: 'smooth' });
  return (
    <div className="group/rail relative">
      <div
        ref={ref}
        className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      <button
        type="button"
        onClick={() => scroll(-1)}
        aria-label="Défiler vers la gauche"
        className="absolute -left-1 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white shadow-lg backdrop-blur transition-opacity hover:bg-black/90"
        style={{ color: accent }}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => scroll(1)}
        aria-label="Défiler vers la droite"
        className="absolute -right-1 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white shadow-lg backdrop-blur transition-opacity hover:bg-black/90"
        style={{ color: accent }}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

/* ── Affiche d'un contenu (miniature réelle + titre + favori) ── */
function ItemPoster({
  item,
  onPlay,
  accent,
  wide,
  isFav,
  onToggleFav,
}: {
  item: ScanYouTubeItem;
  onPlay: (item: ScanYouTubeItem) => void;
  accent: string;
  wide?: boolean;
  isFav?: boolean;
  onToggleFav?: (item: ScanYouTubeItem) => void;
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
        {/* Favori (étoile) */}
        {onToggleFav && item.youtubeId && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFav(item);
            }}
            aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            className="absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 backdrop-blur transition-transform hover:scale-110"
          >
            <Star
              className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`}
              style={{ color: isFav ? '#fbbf24' : 'rgba(255,255,255,0.55)' }}
            />
          </button>
        )}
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
  scope,
  sectionTitle,
  radio,
}: {
  accent: string;
  data: ScanYouTubeData;
  delay?: number;
  /** 'video' → section Films uniquement ; 'music' → section Musique uniquement. */
  scope?: 'video' | 'music';
  /** Titre de la section (ex: « Films & Vidéos », « Musique »). */
  sectionTitle?: string;
  /** Stations radio du foyer — ajoute l'onglet Radio à côté de Vidéos/Musique. */
  radio?: RadioStationData[];
}) {
  type ShowcaseTab = 'video' | 'music' | 'radio';
  const hasRadio = !!radio && radio.length > 0;
  const [tab, setTab] = useState<ShowcaseTab>(
    scope ?? (data.video.length > 0 ? 'video' : data.music.length > 0 ? 'music' : hasRadio ? 'radio' : 'video')
  );
  const [openCategoryId, setOpenCategoryId] = useState<string | null>(null);
  // Lecteur : contenu en cours + file d'attente (playlist en lecture auto)
  const [playing, setPlaying] = useState<{ item: ScanYouTubeItem; queue: string[] } | null>(null);
  const [favs, setFavs] = useState<string[]>([]);

  useEffect(() => {
    // Chargement des favoris hors rendu (évite un setState synchrone en effet)
    const raf = requestAnimationFrame(() => setFavs(loadFavorites()));
    return () => cancelAnimationFrame(raf);
  }, []);

  const toggleFav = (item: ScanYouTubeItem) => {
    if (!item.youtubeId) return;
    setFavs((prev) => {
      const next = prev.includes(item.youtubeId as string)
        ? prev.filter((id) => id !== item.youtubeId)
        : [...prev, item.youtubeId as string];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {
        /* stockage indisponible */
      }
      return next;
    });
  };

  const categories =
    tab === 'video' ? data.video : tab === 'music' ? data.music : [];
  const openCategory = useMemo(
    () => categories.find((c) => c.id === openCategoryId) || null,
    [categories, openCategoryId],
  );

  /* Favoris : tous les contenus des deux onglets, dédupliqués par youtubeId */
  const allItems = useMemo(() => {
    const seen = new Set<string>();
    const items: ScanYouTubeItem[] = [];
    for (const cat of [...data.video, ...data.music]) {
      for (const it of cat.items ?? []) {
        if (it.youtubeId && !seen.has(it.youtubeId)) {
          seen.add(it.youtubeId);
          items.push(it);
        }
      }
    }
    return items;
  }, [data]);
  const favItems = useMemo(
    () => allItems.filter((it) => it.youtubeId && favs.includes(it.youtubeId)),
    [allItems, favs],
  );

  const playItem = (item: ScanYouTubeItem, queue: string[] = []) =>
    setPlaying(item.youtubeId ? { item, queue } : null);

  /* Tout lire : playlist YouTube native → enchaînement automatique */
  const playAll = (items: ScanYouTubeItem[]) => {
    const playable = items.filter((it) => it.youtubeId);
    if (playable.length === 0) return;
    const [first, ...rest] = playable;
    setPlaying({
      item: first,
      queue: rest.map((it) => it.youtubeId as string),
    });
  };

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

  /* Chef d'orchestre audio : YouTube joue → la musique de fond
     s'arrête ; lecteur fermé → elle reprend. */
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(playing ? 'maellis-audio-pause' : 'maellis-audio-resume'));
  }, [playing]);

  const switchTab = (next: ShowcaseTab) => {
    setTab(next);
    setOpenCategoryId(null);
  };

  /* Onglets disponibles : Vidéos, Musique (+ Radio si des stations existent).
     En mode « scopé » (cuisine : sections séparées), le sélecteur est masqué. */
  const TAB_ITEMS: Array<{ key: ShowcaseTab; label: string; icon: React.ElementType }> = [
    ...(data.video.length ? [{ key: 'video' as const, label: 'Vidéos', icon: Film }] : []),
    ...(data.music.length ? [{ key: 'music' as const, label: 'Musique', icon: Music }] : []),
    ...(hasRadio ? [{ key: 'radio' as const, label: 'Radio', icon: RadioIcon }] : []),
  ];
  const kindLabel = tab === 'video' ? 'Vidéos' : 'Musiques';

  const HeaderIcon = tab === 'radio' ? RadioIcon : tab === 'video' ? Film : Music;

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45 }}
      className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
    >
      {/* En-tête + onglets (wrappés — ne doivent jamais déborder du portail) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <HeaderIcon className="h-4 w-4 shrink-0" style={{ color: accent }} />
          <p className="truncate text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
            {sectionTitle ?? 'Divertissement'}
          </p>
        </div>
        {/* Sélecteur Vidéos / Musique / Radio : masqué en mode section scopée */}
        {!scope && TAB_ITEMS.length > 1 && (
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-black/30 p-1">
            {TAB_ITEMS.map(({ key, label, icon: TabIcon }) => (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                  tab === key ? 'text-black' : 'text-white/60 hover:text-white'
                }`}
                style={tab === key ? { background: accent } : undefined}
              >
                <TabIcon className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Ligne discrète : le foyer n'a encore aucune station radio.
          Évite un onglet Radio silencieusement absent (le tableau de
          bord permet d'en ajouter). */}
      {!scope && radio && radio.length === 0 && (
        <p className="-mt-2 mb-3 flex items-center gap-1.5 text-[11px] text-white/40">
          <RadioIcon className="h-3 w-3 shrink-0" />
          Ajoutez des stations de radio depuis le tableau de bord
        </p>
      )}

      {tab === 'radio' && radio && radio.length > 0 ? (
        /* ── Onglet RADIO : stations en direct du foyer ── */
        <RadioStationGrid stations={radio} accent={accent} />
      ) : openCategory ? (
        /* ── Vue rubrique : toutes les affiches de l'univers ── */
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setOpenCategoryId(null)}
              className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/10"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Toutes les rubriques
            </button>
            {/* Tout lire → playlist à démarrage automatique */}
            {openCategory.items.length > 1 && (
              <button
                type="button"
                onClick={() => playAll(openCategory.items)}
                className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold"
                style={{ background: accent, color: '#0a0712' }}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Tout lire ({openCategory.items.length})
              </button>
            )}
          </div>
          <div className="relative mb-4 overflow-hidden rounded-2xl border border-white/10">
            <div className="relative aspect-[2.4/1] w-full">
              {openCategory.imageUrl || openCategory.fallbackThumbnail ? (
                 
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
              <ItemPoster
                key={item.id}
                item={item}
                onPlay={(it) => playItem(it, openCategory.items.filter((o) => o.youtubeId && o.youtubeId !== it.youtubeId).map((o) => o.youtubeId as string))}
                accent={accent}
                wide
                isFav={!!item.youtubeId && favs.includes(item.youtubeId)}
                onToggleFav={toggleFav}
              />
            ))}
          </div>
        </div>
      ) : (
        /* ── Vue parcours : favoris + rail des rubriques + rangées par rubrique ── */
        <div className="flex flex-col gap-4">
          {/* ── Favoris de la famille (lecture enchaînée) ── */}
          {favItems.length > 0 && (
            <div className="-mx-1 px-1">
              <div className="mb-2 flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-white/75">
                  <Star className="h-3.5 w-3.5 fill-current" style={{ color: '#fbbf24' }} />
                  Favoris ({favItems.length})
                </p>
                {favItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => playAll(favItems)}
                    className="flex items-center gap-1 text-[11px] font-bold"
                    style={{ color: accent }}
                  >
                    <Play className="h-3 w-3 fill-current" /> Tout lire
                  </button>
                )}
              </div>
              <Rail accent={accent}>
                {favItems.map((item) => (
                  <ItemPoster
                    key={`fav-${item.id}`}
                    item={item}
                    onPlay={(it) => playItem(it, favItems.filter((o) => o.youtubeId !== it.youtubeId).map((o) => o.youtubeId as string))}
                    accent={accent}
                    isFav
                    onToggleFav={toggleFav}
                  />
                ))}
              </Rail>
            </div>
          )}

          {/* Rail des rubriques */}
          <div className="-mx-1 px-1">
            <p className="mb-2 text-xs font-semibold text-white/75">Rubriques</p>
            <Rail accent={accent}>
              {categories.map((cat) => (
                <CategoryPoster key={cat.id} category={cat} accent={accent} onOpen={setOpenCategoryId} />
              ))}
            </Rail>
          </div>

          {/* Rangée d'affiches par rubrique */}
          {categories.map((cat) => (
            <div key={cat.id} className="-mx-1 px-1">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-white/75">{cat.title}</p>
                <div className="flex items-center gap-3">
                  {cat.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => playAll(cat.items)}
                      className="flex items-center gap-1 text-[11px] font-bold"
                      style={{ color: accent }}
                    >
                      <Play className="h-3 w-3 fill-current" /> Tout lire
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpenCategoryId(cat.id)}
                    className="text-[11px] font-medium transition-colors"
                    style={{ color: accent }}
                  >
                    Tout voir ›
                  </button>
                </div>
              </div>
              <Rail accent={accent}>
                {cat.items.map((item) => (
                  <ItemPoster
                    key={item.id}
                    item={item}
                    onPlay={(it) => playItem(it, cat.items.filter((o) => o.youtubeId && o.youtubeId !== it.youtubeId).map((o) => o.youtubeId as string))}
                    accent={accent}
                    isFav={!!item.youtubeId && favs.includes(item.youtubeId)}
                    onToggleFav={toggleFav}
                  />
                ))}
              </Rail>
            </div>
          ))}
        </div>
      )}

      {/* ── Lecteur plein écran (lecture directe + enchaînement auto) ── */}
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
                <p className="truncate text-sm font-semibold text-white">{playing.item.title}</p>
                <button
                  type="button"
                  onClick={() => setPlaying(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
                  aria-label="Fermer le lecteur"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {playing.item.youtubeId ? (
                <div className="overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${playing.item.youtubeId}?rel=0&autoplay=1${
                      playing.queue.length > 0
                        ? `&playlist=${playing.queue.join(',')}`
                        : ''
                    }`}
                    title={playing.item.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    className="aspect-video w-full"
                  />
                </div>
              ) : (
                <a
                  href={playing.item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex aspect-video w-full items-center justify-center rounded-2xl border border-white/15 text-sm font-medium"
                  style={{ background: `${accent}18`, color: accent }}
                >
                  Ouvrir le contenu sur YouTube ›
                </a>
              )}
              {playing.queue.length > 0 && (
                <p className="mt-2 text-center text-[11px] text-white/50">
                  Lecture automatique : {playing.queue.length} contenu
                  {playing.queue.length > 1 ? 's' : ''} à la suite
                </p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
