'use client';

/* ═══════════════════════════════════════════════════════════════
   MODULE YOUTUBE — centre de gestion des vidéos & musiques

   Deux espaces : YouTube Vidéo / YouTube Musique.
   - Rubriques thématiques (Drame, Thriller, Gospel…) avec image
   - Contenus multiples par rubrique (liens YouTube illimités)
   - Association à une ou plusieurs zones de QR codes
   Tout se répercute automatiquement sur les interfaces de scan.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { toast } from 'sonner';
import { parseYouTubeId, youTubeThumb } from '@/lib/youtube-utils';

type YtKind = 'video' | 'music';

interface YtItem {
  id: string;
  title: string;
  url: string;
  youtubeId: string | null;
  zoneIds: string[];
}

interface YtCategory {
  id: string;
  kind: YtKind;
  title: string;
  imageUrl: string | null;
  items: YtItem[];
}

interface ZoneLite {
  id: string;
  name: string;
}

interface CatForm {
  mode: 'create' | 'edit';
  id?: string;
  title: string;
  imageUrl: string;
}

interface ItemForm {
  mode: 'create' | 'edit';
  id?: string;
  url: string;
  title: string;
  zoneIds: string[];
}

export function YoutubeManager() {
  const [categories, setCategories] = useState<YtCategory[]>([]);
  const [zones, setZones] = useState<ZoneLite[]>([]);
  const [kind, setKind] = useState<YtKind>('video');
  const [openCatId, setOpenCatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [catForm, setCatForm] = useState<CatForm | null>(null);
  const [itemForm, setItemForm] = useState<ItemForm | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  /* ─── Chargement ─── */
  const fetchAll = useCallback(async () => {
    try {
      const [ytRes, zoneRes] = await Promise.all([
        fetch('/api/youtube'),
        fetch('/api/zones'),
      ]);
      if (ytRes.ok) {
        const data = await ytRes.json();
        setCategories(data.categories || []);
      }
      if (zoneRes.ok) {
        const data = await zoneRes.json();
        setZones(
          (data.zones || []).map((z: { id: string; name: string }) => ({ id: z.id, name: z.name })),
        );
      }
    } catch {
      toast.error('Erreur réseau — rechargez la page');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  /* ─── Helpers ─── */
  const kindCats = categories.filter((c) => c.kind === kind);
  const openCat = openCatId ? kindCats.find((c) => c.id === openCatId) || null : null;
  const zoneName = (zoneId: string) => zones.find((z) => z.id === zoneId)?.name || 'Zone';
  const kindLabel = kind === 'video' ? 'vidéo' : 'musique';
  const KindIcon = kind === 'video' ? Film : Music;

  /* ─── Upload d'image de rubrique (bibliothèque multimédia) ─── */
  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Choisissez un fichier image (jpg, png, webp…)');
      return;
    }
    setUploadingImg(true);
    try {
      const buffer = await file.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const res = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || 'image/png',
          dataBase64: btoa(binary),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.item?.id) {
        const url = `/api/media?id=${data.item.id}`;
        setCatForm((prev) => (prev ? { ...prev, imageUrl: url } : prev));
        toast.success('Image enregistrée');
      } else {
        toast.error(data?.error || "Échec de l'envoi de l'image");
      }
    } catch {
      toast.error("Échec de l'envoi de l'image");
    } finally {
      setUploadingImg(false);
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  /* ─── CRUD rubrique ─── */
  const saveCategory = async () => {
    if (!catForm) return;
    const title = catForm.title.trim();
    if (!title) {
      toast.error('Donnez un titre à la rubrique');
      return;
    }
    setSaving(true);
    try {
      const body = { title, imageUrl: catForm.imageUrl.trim() || null };
      const res =
        catForm.mode === 'create'
          ? await fetch('/api/youtube/categories', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ kind, ...body }),
            })
          : await fetch(`/api/youtube/categories/${catForm.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(catForm.mode === 'create' ? 'Rubrique créée' : 'Rubrique modifiée');
        setCatForm(null);
        await fetchAll();
      } else {
        toast.error(data?.error || 'Échec de l’enregistrement');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (cat: YtCategory) => {
    if (
      !window.confirm(
        `Supprimer la rubrique « ${cat.title} » et ses ${cat.items.length} contenu(s) ?`,
      )
    )
      return;
    try {
      const res = await fetch(`/api/youtube/categories/${cat.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Rubrique supprimée');
        if (openCatId === cat.id) setOpenCatId(null);
        await fetchAll();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || 'Échec de la suppression');
      }
    } catch {
      toast.error('Erreur réseau');
    }
  };

  /* ─── CRUD contenu ─── */
  const saveItem = async () => {
    if (!itemForm) return;
    const url = itemForm.url.trim();
    if (!url) {
      toast.error('Collez le lien YouTube');
      return;
    }
    if (!parseYouTubeId(url)) {
      toast.error('Lien YouTube non reconnu (watch, youtu.be, Shorts, YouTube Music)');
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: itemForm.title.trim() || undefined,
        zoneIds: itemForm.zoneIds,
      };
      const res =
        itemForm.mode === 'create'
          ? await fetch('/api/youtube/items', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ categoryId: openCatId, url, ...body }),
            })
          : await fetch(`/api/youtube/items/${itemForm.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url, ...body }),
            });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        toast.success(itemForm.mode === 'create' ? 'Contenu ajouté' : 'Contenu modifié');
        setItemForm(null);
        await fetchAll();
      } else {
        toast.error(data?.error || 'Échec de l’enregistrement');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const deleteItem = async (item: YtItem) => {
    if (!window.confirm(`Supprimer « ${item.title} » ?`)) return;
    try {
      const res = await fetch(`/api/youtube/items/${item.id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Contenu supprimé');
        await fetchAll();
      } else {
        toast.error('Échec de la suppression');
      }
    } catch {
      toast.error('Erreur réseau');
    }
  };

  const toggleItemZone = (zoneId: string) => {
    setItemForm((prev) => {
      if (!prev) return prev;
      const has = prev.zoneIds.includes(zoneId);
      return {
        ...prev,
        zoneIds: has ? prev.zoneIds.filter((z) => z !== zoneId) : [...prev.zoneIds, zoneId],
      };
    });
  };

  /* ─── Chargement ─── */
  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
      </div>
    );
  }

  /* ═══ Détail d'une rubrique ═══ */
  if (openCat) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => {
            setOpenCatId(null);
            setItemForm(null);
          }}
          className="flex items-center gap-1.5 text-xs font-medium text-foreground/60 transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Toutes les rubriques
        </button>

        {/* Bannière rubrique */}
        <div className="relative overflow-hidden rounded-2xl border border-[var(--accent-primary)]/20">
          <div className="relative aspect-[2.6/1] w-full">
            {openCat.imageUrl || openCat.items.some((i) => i.youtubeId) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={
                  openCat.imageUrl ||
                  youTubeThumb(openCat.items.find((i) => i.youtubeId)?.youtubeId as string)
                }
                alt={openCat.title}
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-[var(--accent-primary)]/10">
                <KindIcon className="h-10 w-10 text-[var(--accent-primary)]/50" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-lg font-bold text-white drop-shadow">{openCat.title}</p>
                <p className="text-xs text-white/70">
                  {openCat.items.length} contenu{openCat.items.length > 1 ? 's' : ''} · rubrique{' '}
                  {kindLabel}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCatForm({
                      mode: 'edit',
                      id: openCat.id,
                      title: openCat.title,
                      imageUrl: openCat.imageUrl || '',
                    })
                  }
                  className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/40 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-black/60"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Modifier
                </button>
                <button
                  type="button"
                  onClick={() => deleteCategory(openCat)}
                  className="flex items-center gap-1.5 rounded-lg border border-red-400/30 bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Supprimer
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Formulaire contenu (ajout / édition) */}
        {itemForm ? (
          <div className="glass rounded-xl p-4">
            <p className="mb-3 text-sm font-semibold text-foreground">
              {itemForm.mode === 'create' ? 'Nouveau contenu' : 'Modifier le contenu'}
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-foreground/60">
                  Lien YouTube {kindLabel === 'vidéo' ? '(vidéo)' : '(musique)'} *
                </label>
                <input
                  type="url"
                  value={itemForm.url}
                  onChange={(e) => setItemForm({ ...itemForm, url: e.target.value })}
                  placeholder="https://www.youtube.com/watch?v=… ou music.youtube.com/watch?v=…"
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-foreground/30 focus:border-[var(--accent-primary)] focus:outline-none"
                />
                {parseYouTubeId(itemForm.url) && (
                  <div className="mt-2 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={youTubeThumb(parseYouTubeId(itemForm.url) as string)}
                      alt="Aperçu"
                      className="h-16 w-28 rounded-lg border border-border object-cover"
                    />
                    <p className="text-xs text-foreground/50">
                      Aperçu : la miniature réelle de la vidéo sera affichée sur les QR codes.
                    </p>
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs text-foreground/60">
                  Titre (optionnel — récupéré automatiquement si vide)
                </label>
                <input
                  type="text"
                  value={itemForm.title}
                  onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })}
                  placeholder="Ex : Le Parrain — film complet"
                  className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-foreground/30 focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-foreground/60">
                  Zones de QR codes où diffuser ce contenu
                </label>
                <div className="flex flex-wrap gap-2">
                  {zones.length === 0 && (
                    <p className="text-xs text-foreground/40">
                      Aucune zone — créez vos zones dans « Zones & QR ».
                    </p>
                  )}
                  {zones.map((zone) => {
                    const selected = itemForm.zoneIds.includes(zone.id);
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => toggleItemZone(zone.id)}
                        className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                            : 'border-border text-foreground/60 hover:border-[var(--accent-primary)]/40'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" />}
                        {zone.name}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-foreground/40">
                  Aucune zone sélectionnée = contenu en réserve (non diffusé).
                </p>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={saveItem}
                  className="flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {itemForm.mode === 'create' ? 'Ajouter' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  onClick={() => setItemForm(null)}
                  className="h-10 rounded-lg border border-border px-4 text-sm text-foreground/70 transition-colors hover:bg-foreground/5"
                >
                  Annuler
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() =>
              setItemForm({ mode: 'create', url: '', title: '', zoneIds: [] })
            }
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--accent-primary)]/40 text-sm font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-primary)]/10"
          >
            <Plus className="h-4 w-4" />
            Ajouter une {kindLabel} dans cette rubrique
          </button>
        )}

        {/* Contenus de la rubrique */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {openCat.items.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass overflow-hidden rounded-xl"
            >
              <div className="relative aspect-video w-full">
                {item.youtubeId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={youTubeThumb(item.youtubeId)}
                    alt={item.title}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-foreground/5">
                    <Play className="h-6 w-6 text-foreground/30" />
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-6">
                  <p className="line-clamp-1 text-xs font-semibold text-white">{item.title}</p>
                </div>
              </div>
              <div className="space-y-2 p-3">
                <div className="flex flex-wrap gap-1">
                  {item.zoneIds.length === 0 ? (
                    <span className="text-[11px] text-foreground/40">Aucune zone associée</span>
                  ) : (
                    item.zoneIds.map((zid) => (
                      <span
                        key={zid}
                        className="rounded-full bg-[var(--accent-primary)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]"
                      >
                        {zoneName(zid)}
                      </span>
                    ))
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setItemForm({
                        mode: 'edit',
                        id: item.id,
                        url: item.url,
                        title: item.title,
                        zoneIds: item.zoneIds,
                      })
                    }
                    className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-foreground/70 transition-colors hover:bg-foreground/5"
                  >
                    <Pencil className="h-3 w-3" />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteItem(item)}
                    className="flex items-center gap-1 rounded-lg border border-red-400/30 px-2.5 py-1 text-[11px] font-medium text-red-400 transition-colors hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3 w-3" />
                    Supprimer
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
        {openCat.items.length === 0 && (
          <p className="py-4 text-center text-sm text-foreground/40">
            Aucun contenu dans cette rubrique — collez votre premier lien YouTube.
          </p>
        )}
      </div>
    );
  }

  /* ═══ Liste des rubriques ═══ */
  return (
    <div className="space-y-5">
      {/* En-tête */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)]/10">
          <Youtube className="h-5 w-5 text-[var(--accent-primary)]" />
        </div>
        <div>
          <h1 className="text-xl font-serif font-semibold text-foreground">YouTube</h1>
          <p className="text-xs text-foreground/60">
            Vidéos et musiques diffusées sur vos QR codes — gestion centralisée, façon Netflix.
          </p>
        </div>
      </div>

      {/* Sélecteur d'espace */}
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            { id: 'video' as YtKind, label: 'YouTube Vidéo', icon: Film, hint: 'Films, séries, documentaires…' },
            { id: 'music' as YtKind, label: 'YouTube Musique', icon: Music, hint: 'Genres, artistes, gospel…' },
          ]
        ).map((space) => {
          const active = kind === space.id;
          const cats = categories.filter((c) => c.kind === space.id);
          const count = cats.reduce((n, c) => n + c.items.length, 0);
          const Icon = space.icon;
          return (
            <button
              key={space.id}
              type="button"
              onClick={() => setKind(space.id)}
              className={`rounded-xl border p-4 text-left transition-all ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
                  : 'border-border hover:border-[var(--accent-primary)]/40'
              }`}
            >
              <Icon
                className={`mb-2 h-5 w-5 ${active ? 'text-[var(--accent-primary)]' : 'text-foreground/50'}`}
              />
              <p className={`text-sm font-semibold ${active ? 'text-[var(--accent-primary)]' : 'text-foreground'}`}>
                {space.label}
              </p>
              <p className="text-[11px] text-foreground/50">{space.hint}</p>
              <p className="mt-1 text-[11px] text-foreground/40">
                {cats.length} rubrique{cats.length > 1 ? 's' : ''} · {count} contenu{count > 1 ? 's' : ''}
              </p>
            </button>
          );
        })}
      </div>

      {/* Formulaire rubrique */}
      {catForm ? (
        <div className="glass rounded-xl p-4">
          <p className="mb-3 text-sm font-semibold text-foreground">
            {catForm.mode === 'create' ? 'Nouvelle rubrique' : 'Modifier la rubrique'}
          </p>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-foreground/60">Titre de la rubrique *</label>
              <input
                type="text"
                value={catForm.title}
                onChange={(e) => setCatForm({ ...catForm, title: e.target.value })}
                placeholder={
                  kind === 'video'
                    ? 'Ex : Drame, Thriller, Comédie, Documentaires…'
                    : 'Ex : Gospel, Jazz, Musique africaine, Variété…'
                }
                className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-foreground/30 focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-foreground/60">Image de présentation</label>
              <div className="flex items-start gap-3">
                <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-lg border border-border bg-foreground/5">
                  {catForm.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={catForm.imageUrl} alt="Rubrique" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <ImageIcon className="h-5 w-5 text-foreground/25" />
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => imgInputRef.current?.click()}
                      disabled={uploadingImg}
                      className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground/70 transition-colors hover:bg-foreground/5 disabled:opacity-50"
                    >
                      {uploadingImg ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5" />
                      )}
                      Choisir une image
                    </button>
                    {catForm.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setCatForm({ ...catForm, imageUrl: '' })}
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-foreground/60 transition-colors hover:bg-foreground/5"
                      >
                        <X className="h-3.5 w-3.5" />
                        Retirer
                      </button>
                    )}
                    <input
                      ref={imgInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageFile(e.target.files?.[0])}
                    />
                  </div>
                  <input
                    type="url"
                    value={catForm.imageUrl}
                    onChange={(e) => setCatForm({ ...catForm, imageUrl: e.target.value })}
                    placeholder="…ou collez directement l'URL d'une image"
                    className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground placeholder:text-foreground/30 focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <p className="text-[11px] text-foreground/40">
                    À défaut d&apos;image, la miniature de la première vidéo de la rubrique sera utilisée.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={saveCategory}
                className="flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {catForm.mode === 'create' ? 'Créer la rubrique' : 'Enregistrer'}
              </button>
              <button
                type="button"
                onClick={() => setCatForm(null)}
                className="h-10 rounded-lg border border-border px-4 text-sm text-foreground/70 transition-colors hover:bg-foreground/5"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setCatForm({ mode: 'create', title: '', imageUrl: '' })}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--accent-primary)]/40 text-sm font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-primary)]/10"
        >
          <Plus className="h-4 w-4" />
          Nouvelle rubrique {kindLabel}
        </button>
      )}

      {/* Grille des rubriques */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {kindCats.map((cat) => (
          <motion.div
            key={cat.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass group cursor-pointer overflow-hidden rounded-xl"
            onClick={() => {
              setOpenCatId(cat.id);
              setItemForm(null);
            }}
          >
            <div className="relative aspect-video w-full">
              {cat.imageUrl || cat.items.some((i) => i.youtubeId) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={
                    cat.imageUrl ||
                    youTubeThumb(cat.items.find((i) => i.youtubeId)?.youtubeId as string)
                  }
                  alt={cat.title}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-[var(--accent-primary)]/10">
                  <KindIcon className="h-7 w-7 text-[var(--accent-primary)]/40" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-6">
                <p className="line-clamp-1 text-xs font-bold text-white">{cat.title}</p>
                <p className="text-[10px] text-white/60">
                  {cat.items.length} contenu{cat.items.length > 1 ? 's' : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 p-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCatForm({
                    mode: 'edit',
                    id: cat.id,
                    title: cat.title,
                    imageUrl: cat.imageUrl || '',
                  });
                }}
                className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-foreground/70 transition-colors hover:bg-foreground/5"
              >
                <Pencil className="h-3 w-3" />
                Éditer
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteCategory(cat);
                }}
                className="flex items-center gap-1 rounded-lg border border-red-400/30 px-2.5 py-1 text-[11px] font-medium text-red-400 transition-colors hover:bg-red-500/10"
              >
                <Trash2 className="h-3 w-3" />
              </button>
              <span className="ml-auto text-[11px] font-medium text-[var(--accent-primary)] opacity-0 transition-opacity group-hover:opacity-100">
                Ouvrir ›
              </span>
            </div>
          </motion.div>
        ))}
      </div>

      {kindCats.length === 0 && (
        <div className="rounded-xl border border-dashed border-border py-10 text-center">
          <KindIcon className="mx-auto mb-3 h-8 w-8 text-foreground/25" />
          <p className="text-sm font-medium text-foreground/60">Aucune rubrique pour l&apos;instant</p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-foreground/40">
            {kind === 'video'
              ? 'Créez vos rubriques (Films, Thriller, Drame, Guerre, Comédie, Action, Romance, Documentaires, Séries…) puis ajoutez vos vidéos.'
              : 'Créez vos rubriques (Musique africaine, Internationale, Gospel, Jazz, Variété…) puis ajoutez vos musiques.'}
          </p>
        </div>
      )}

      <p className="rounded-xl border border-border/60 bg-foreground/[0.03] p-3 text-[11px] leading-relaxed text-foreground/50">
        Tout ce que vous configurez ici apparaît automatiquement sur les QR codes des zones
        sélectionnées : l&apos;utilisateur scanne, choisit l&apos;onglet Vidéos ou Musique, clique
        sur une rubrique puis sur une image pour lancer la lecture.
      </p>
    </div>
  );
}
