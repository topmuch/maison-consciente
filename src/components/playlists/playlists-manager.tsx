'use client';

/* ═══════════════════════════════════════════════════════
   PLAYLISTS MANAGER — Gestion complète des playlists & films
   Page dashboard /dashboard/playlists

   Onglet 1 « Mes playlists » :
   - CRUD playlists (créer, modifier, dupliquer, supprimer)
   - Drag & drop pour réordonner les éléments (@dnd-kit)
   - Programmation : jour + heure + récurrence
   - Statistiques : lectures, dernier visionnage

   Onglet 2 « Bibliothèque » :
   - Ajout par URL YouTube (ID extrait + miniature auto)
   - Métadonnées : titre, genre, année, durée, description, acteurs
   - Recherche + filtres genre / durée
   - Continue watching du foyer
   ═══════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Calendar,
  Check,
  Clapperboard,
  Copy,
  Film,
  GripVertical,
  Library,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
  Clock,
  Repeat,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDuration } from '@/lib/youtube';

/* ═══════════ Types ═══════════ */

interface PlaylistMedia {
  id: string;
  title: string;
  type: string;
  source: string;
  youtubeId: string | null;
  posterUrl: string | null;
  durationSec: number;
  genre: string;
  year: number | null;
  description?: string;
}

interface PlaylistItem {
  id: string;
  position: number;
  addedByName: string;
  media: PlaylistMedia;
}

interface Playlist {
  id: string;
  name: string;
  type: string;
  zoneSlug: string | null;
  createdByName: string;
  scheduleEnabled: boolean;
  scheduleDay: string | null;
  scheduleTime: string | null;
  recurring: string;
  plays: number;
  lastPlayedAt: string | null;
  items: PlaylistItem[];
  votes: Array<{ mediaId: string; memberName: string; value: number }>;
}

interface WatchProgressItem {
  positionSec: number;
  durationSec: number;
  deviceLabel: string;
  memberName: string;
  updatedAt: string;
  media: { id: string; title: string; posterUrl: string | null; durationSec: number };
}

const PLAYLIST_TYPES = [
  { value: 'movie', label: 'Films', badge: '#ff7a59' },
  { value: 'serie', label: 'Séries', badge: '#8b5cf6' },
  { value: 'youtube', label: 'YouTube', badge: '#fb7185' },
  { value: 'music', label: 'Musique', badge: '#00e5d0' },
];

const DAYS = [
  { value: 'monday', label: 'Lundi' },
  { value: 'tuesday', label: 'Mardi' },
  { value: 'wednesday', label: 'Mercredi' },
  { value: 'thursday', label: 'Jeudi' },
  { value: 'friday', label: 'Vendredi' },
  { value: 'saturday', label: 'Samedi' },
  { value: 'sunday', label: 'Dimanche' },
];

const RECURRING = [
  { value: 'weekly', label: 'Chaque semaine' },
  { value: 'daily', label: 'Chaque jour' },
  { value: 'monthly', label: 'Chaque mois' },
  { value: 'once', label: 'Une seule fois' },
];

function badgeColor(type: string): string {
  return PLAYLIST_TYPES.find((t) => t.value === type)?.badge || '#ff7a59';
}

function typeLabel(type: string): string {
  return PLAYLIST_TYPES.find((t) => t.value === type)?.label || type;
}

/* ═══════════ Élément triable (drag & drop) ═══════════ */

function SortableItem({
  item,
  onRemove,
}: {
  item: PlaylistItem;
  onRemove: (itemId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : undefined,
      }}
      className={`flex items-center gap-3 rounded-xl border p-2.5 ${
        isDragging
          ? 'border-[#00e5d0]/40 bg-[#00e5d0]/10 shadow-lg'
          : 'border-border bg-muted/30 hover:bg-muted/50'
      }`}
    >
      <button
        {...attributes}
        {...listeners}
        className="flex h-9 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg hover:bg-muted active:cursor-grabbing"
        aria-label="Réordonner"
      >
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </button>
      <span className="w-5 text-center text-xs text-muted-foreground">
        {item.position + 1}
      </span>
      { }
      <img
        src={
          item.media.posterUrl ||
          (item.media.youtubeId
            ? `https://i.ytimg.com/vi/${item.media.youtubeId}/hqdefault.jpg`
            : '')
        }
        alt={`Miniature ${item.media.title}`}
        loading="lazy"
        className="h-12 w-[84px] shrink-0 rounded-lg object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.media.title}</p>
        <p className="text-xs text-muted-foreground">
          {formatDuration(item.media.durationSec)}
          {item.media.year ? ` • ${item.media.year}` : ''}
          {item.addedByName ? ` • ajouté par ${item.addedByName}` : ''}
        </p>
      </div>
      <button
        onClick={() => onRemove(item.id)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-400"
        aria-label={`Retirer ${item.media.title}`}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/* ═══════════ Dialog création / édition playlist ═══════════ */

function PlaylistDialog({
  open,
  editing,
  library,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: Playlist | null;
  library: PlaylistMedia[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState('movie');
  const [schedEnabled, setSchedEnabled] = useState(false);
  const [day, setDay] = useState('saturday');
  const [time, setTime] = useState('20:00');
  const [recurring, setRecurring] = useState('weekly');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /* ── Remplir en mode édition ── */
  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setType(editing.type);
      setSchedEnabled(editing.scheduleEnabled);
      setDay(editing.scheduleDay || 'saturday');
      setTime(editing.scheduleTime || '20:00');
      setRecurring(editing.recurring || 'weekly');
      setOrderIds(editing.items.map((it) => it.media.id));
      setSelectedIds(new Set(editing.items.map((it) => it.media.id)));
    } else {
      setName('');
      setType('movie');
      setSchedEnabled(false);
      setDay('saturday');
      setTime('20:00');
      setRecurring('weekly');
      setSelectedIds(new Set());
      setOrderIds([]);
    }
    setSearch('');
    setError(null);
  }, [open, editing]);

  /* ── Ajout/retrait d'un média ── */
  const toggleMedia = (mediaId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(mediaId)) {
        next.delete(mediaId);
        setOrderIds((o) => o.filter((id) => id !== mediaId));
      } else {
        next.add(mediaId);
        setOrderIds((o) => [...o, mediaId]);
      }
      return next;
    });
  };

  /* ── Drag & drop de l'ordre des médias sélectionnés (mode édition) ── */
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrderIds((prev) => {
      const oldIndex = prev.indexOf(String(active.id));
      const newIndex = prev.indexOf(String(over.id));
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  const filteredLibrary = useMemo(
    () =>
      library.filter((m) =>
        search.trim() ? m.title.toLowerCase().includes(search.trim().toLowerCase()) : true
      ),
    [library, search]
  );

  const totalSelected = orderIds.reduce((sum, id) => {
    const m = library.find((x) => x.id === id);
    return sum + (m?.durationSec || 0);
  }, 0);

  const save = async () => {
    if (!name.trim()) {
      setError('Le nom est requis');
      return;
    }
    if (schedEnabled && (!day || !time)) {
      setError('Jour et heure requis si programmation activée');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const schedule = { enabled: schedEnabled, day, time, recurring };

      let res: Response;
      if (editing) {
        /* ── Édition : PATCH métadonnées + resynchronisation des items ── */
        res = await fetch(`/api/playlists/${editing.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), type, schedule }),
        });
        if (res.ok) {
          /* Diff des items : ajouter les nouveaux, retirer ceux supprimés */
          const currentIds = new Set(editing.items.map((it) => it.media.id));
          const nextIds = new Set(orderIds);
          const toRemove = editing.items.filter((it) => !nextIds.has(it.media.id));
          const toAdd = orderIds.filter((id) => !currentIds.has(id));

          for (const item of toRemove) {
            await fetch(`/api/playlists/${editing.id}/items?itemId=${item.id}`, {
              method: 'DELETE',
            });
          }
          for (const mediaId of toAdd) {
            await fetch(`/api/playlists/${editing.id}/items`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mediaId, addedByName: 'Dashboard' }),
            });
          }
          /* Réordonner selon orderIds */
          const refreshed = await fetch(`/api/playlists/${editing.id}`).then((r) => r.json());
          if (refreshed.success) {
            const idToItem = new Map<string, string>(
              refreshed.playlist.items.map((it: PlaylistItem) => [it.media.id, it.id])
            );
            const itemOrder = orderIds
              .map((mid) => idToItem.get(mid))
              .filter(Boolean) as string[];
            if (itemOrder.length > 0) {
              await fetch(`/api/playlists/${editing.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ itemOrder }),
              });
            }
          }
        }
      } else {
        res = await fetch('/api/playlists', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), type, schedule, mediaIds: orderIds }),
        });
      }

      const json = await res.json();
      if (json.success) {
        onSaved();
        onClose();
      } else {
        setError(json.error || 'Erreur lors de la sauvegarde');
      }
    } catch {
      setError('Erreur de connexion au serveur');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? null : onClose())}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clapperboard className="h-5 w-5 text-[#00e5d0]" />
            {editing ? 'Modifier la playlist' : 'Nouvelle playlist'}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? 'Ajoutez, retirez et réordonnez les films, puis enregistrez.'
              : 'Nommez votre playlist, choisissez les contenus et programmez-la.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Nom */}
          <div className="space-y-1.5">
            <Label htmlFor="pl-name">Nom</Label>
            <Input
              id="pl-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Soirée Famille"
              maxLength={120}
            />
          </div>

          {/* Type */}
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLAYLIST_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Programmation */}
          <div className="rounded-xl border p-3 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#ff7a59]" />
                <Label className="text-sm font-medium">Programmer automatiquement</Label>
              </div>
              <Switch checked={schedEnabled} onCheckedChange={setSchedEnabled} />
            </div>
            {schedEnabled && (
              <div className="grid grid-cols-3 gap-2">
                <Select value={day} onValueChange={setDay}>
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DAYS.map((d) => (
                      <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="text-xs"
                />
                <Select value={recurring} onValueChange={setRecurring}>
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RECURRING.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {schedEnabled && (
              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" />
                À l'heure programmée, la page Salon affiche une carte avec bouton « Lancer ».
              </p>
            )}
          </div>

          {/* Sélection contenus */}
          <div className="space-y-2">
            <Label>
              Contenus ({selectedIds.size} sélectionné{selectedIds.size > 1 ? 's' : ''} •{' '}
              {formatDuration(totalSelected)})
            </Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un film…"
                className="pl-8"
              />
            </div>

            {/* Ordre sélectionné (drag & drop en mode édition) */}
            {editing && orderIds.length > 0 && (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={orderIds} strategy={verticalListSortingStrategy}>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border p-2">
                    {orderIds.map((id) => {
                      const m = library.find((x) => x.id === id);
                      const item = editing.items.find((it) => it.media.id === id);
                      if (!m || !item) return null;
                      return (
                        <SortableItem
                          key={id}
                          item={{ ...item, media: m }}
                          onRemove={() => toggleMedia(id)}
                        />
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {/* Bibliothèque à cocher */}
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border p-2">
              {filteredLibrary.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  {library.length === 0
                    ? 'Bibliothèque vide — ajoutez des films dans l\u2019onglet Bibliothèque'
                    : 'Aucun résultat'}
                </p>
              ) : (
                filteredLibrary.map((m) => {
                  const checked = selectedIds.has(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg p-2 transition-colors ${
                        checked ? 'bg-[#00e5d0]/10' : 'hover:bg-muted/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMedia(m.id)}
                        className="h-4 w-4 accent-[#00e5d0]"
                      />
                      { }
                      <img
                        src={
                          m.posterUrl ||
                          (m.youtubeId ? `https://i.ytimg.com/vi/${m.youtubeId}/hqdefault.jpg` : '')
                        }
                        alt={`Miniature ${m.title}`}
                        loading="lazy"
                        className="h-10 w-[68px] shrink-0 rounded object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{m.title}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {m.genre || '—'} • {formatDuration(m.durationSec)}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            {/* Preview */}
            {!editing && selectedIds.size > 0 && (
              <div className="rounded-xl border border-[#00e5d0]/20 bg-[#00e5d0]/5 p-2.5">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#00e5d0]">
                  Aperçu de la playlist
                </p>
                <p className="text-xs text-muted-foreground">
                  {orderIds
                    .map((id, i) => {
                      const m = library.find((x) => x.id === id);
                      return m ? `${i + 1}. ${m.title}` : '';
                    })
                    .filter(Boolean)
                    .join(' → ')}
                </p>
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>
          )}

          <div className="flex gap-2">
            <Button
              onClick={save}
              disabled={saving}
              className="flex-1 bg-gradient-to-r from-[#ff7a59] to-[#ff9a80] text-white hover:from-[#ff8a6b] hover:to-[#ffaa90]"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {editing ? 'Enregistrer' : 'Créer la playlist'}
            </Button>
            <Button variant="outline" onClick={onClose} disabled={saving}>
              Annuler
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ═══════════ Onglet Playlists ═══════════ */

function PlaylistsTab({
  playlists,
  loading,
  onReload,
  onEdit,
  onToggleDetail,
  detailId,
}: {
  playlists: Playlist[];
  loading: boolean;
  onReload: () => void;
  onEdit: (pl: Playlist) => void;
  onToggleDetail: (id: string) => void;
  detailId: string | null;
}) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleItemDragEnd = async (event: DragEndEvent, playlist: Playlist) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = playlist.items.findIndex((it) => it.id === active.id);
    const newIndex = playlist.items.findIndex((it) => it.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(playlist.items, oldIndex, newIndex);
    const itemOrder = reordered.map((it) => it.id);
    await fetch(`/api/playlists/${playlist.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemOrder }),
    });
    onReload();
  };

  const handleDuplicate = async (id: string) => {
    setDuplicating(id);
    try {
      await fetch(`/api/playlists/${id}/duplicate`, { method: 'POST' });
      onReload();
    } finally {
      setDuplicating(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    await fetch(`/api/playlists/${deleteId}`, { method: 'DELETE' });
    setDeleteId(null);
    onReload();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-[#00e5d0]" />
      </div>
    );
  }

  if (playlists.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed py-14 text-center">
        <Clapperboard className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">
          Aucune playlist — créez la première (ex : « Soirée Famille »).
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {playlists.map((pl) => {
          const total = pl.items.reduce((s, it) => s + (it.media.durationSec || 0), 0);
          const isOpen = detailId === pl.id;
          return (
            <motion.div
              key={pl.id}
              layout
              className="rounded-2xl border bg-card p-4 shadow-sm"
            >
              {/* ── En-tête carte ── */}
              <div className="flex items-start gap-3">
                <button
                  onClick={() => onToggleDetail(pl.id)}
                  aria-expanded={isOpen}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105"
                  style={{
                    background: 'rgba(255,122,89,0.14)',
                    boxShadow: '0 0 16px rgba(255,122,89,0.28)',
                    color: '#ff7a59',
                  }}
                  aria-label={`Ouvrir ${pl.name}`}
                >
                  <Play className="h-5 w-5 fill-current" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-bold leading-tight">{pl.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge
                      className="border-0 text-[10px] font-bold text-white"
                      style={{ background: badgeColor(pl.type) }}
                    >
                      {typeLabel(pl.type)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {pl.items.length} élément{pl.items.length > 1 ? 's' : ''} • {formatDuration(total)}
                    </span>
                    {pl.scheduleEnabled && pl.scheduleDay && pl.scheduleTime && (
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <Clock className="h-2.5 w-2.5" />
                        {DAYS.find((d) => d.value === pl.scheduleDay)?.label} {pl.scheduleTime}
                      </Badge>
                    )}
                  </div>
                </div>
                {/* Actions discrètes */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => onEdit(pl)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label={`Modifier ${pl.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDuplicate(pl.id)}
                    disabled={duplicating === pl.id}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label={`Dupliquer ${pl.name}`}
                  >
                    {duplicating === pl.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    onClick={() => setDeleteId(pl.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-400"
                    aria-label={`Supprimer ${pl.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* ── Stats ── */}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Play className="h-3 w-3" /> {pl.plays} lecture{pl.plays > 1 ? 's' : ''}
                </span>
                <span className="flex items-center gap-1">
                  <Repeat className="h-3 w-3" />
                  {pl.lastPlayedAt
                    ? `dernière : ${new Date(pl.lastPlayedAt).toLocaleDateString('fr-FR', {
                        day: 'numeric',
                        month: 'short',
                      })}`
                    : 'jamais lancée'}
                </span>
                <span>créée par {pl.createdByName || 'Foyer'}</span>
              </div>

              {/* ── Détail déroulé : drag & drop ── */}
              <AnimatePresence>
                {isOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 border-t pt-3">
                      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                        <GripVertical className="h-3.5 w-3.5" />
                        Glissez pour réordonner
                      </p>
                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={(e) => handleItemDragEnd(e, pl)}
                      >
                        <SortableContext
                          items={pl.items.map((it) => it.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                            {pl.items.map((it) => (
                              <SortableItem
                                key={it.id}
                                item={it}
                                onRemove={async (itemId) => {
                                  await fetch(
                                    `/api/playlists/${pl.id}/items?itemId=${itemId}`,
                                    { method: 'DELETE' }
                                  );
                                  onReload();
                                }}
                              />
                            ))}
                          </div>
                        </SortableContext>
                      </DndContext>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>

      {/* Confirmation suppression */}
      <AlertDialog open={deleteId !== null} onOpenChange={(v) => (v ? null : setDeleteId(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette playlist ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {playlists.find((p) => p.id === deleteId)?.name} » sera définitivement supprimée.
              Les films restent dans la bibliothèque.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-red-500 text-white hover:bg-red-600"
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* ═══════════ Onglet Bibliothèque ═══════════ */

function LibraryTab({
  library,
  genres,
  loading,
  onReload,
  onOpenPlaylists,
}: {
  library: PlaylistMedia[];
  genres: string[];
  loading: boolean;
  onReload: () => void;
  onOpenPlaylists: () => void;
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('movie');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');
  const [durationMin, setDurationMin] = useState('');
  const [description, setDescription] = useState('');
  const [actors, setActors] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  const [search, setSearch] = useState('');
  const [genreFilter, setGenreFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState('all');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [progress, setProgress] = useState<WatchProgressItem[]>([]);

  useEffect(() => {
    fetch('/api/media/progress?list=1')
      .then((r) => r.json())
      .then((json) => setProgress(json.items || []))
      .catch(() => setProgress([]));
  }, []);

  const addMedia = async () => {
    if (!url.trim() || !title.trim()) {
      setAddError('URL YouTube et titre requis');
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const res = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          title,
          type,
          genre,
          year: year ? Number(year) : undefined,
          durationMin: durationMin ? Number(durationMin) : undefined,
          description,
          actors: actors
            ? actors.split(',').map((a) => a.trim()).filter(Boolean)
            : [],
        }),
      });
      const json = await res.json();
      if (json.success) {
        setUrl('');
        setTitle('');
        setGenre('');
        setYear('');
        setDurationMin('');
        setDescription('');
        setActors('');
        setAdded(true);
        setTimeout(() => setAdded(false), 2500);
        onReload();
      } else {
        setAddError(json.error || 'Erreur lors de l\u2019ajout');
      }
    } catch {
      setAddError('Erreur de connexion au serveur');
    } finally {
      setAdding(false);
    }
  };

  const filtered = useMemo(
    () =>
      library.filter((m) => {
        if (search.trim() && !m.title.toLowerCase().includes(search.trim().toLowerCase()))
          return false;
        if (genreFilter !== 'all' && m.genre !== genreFilter) return false;
        if (durationFilter === 'short' && (m.durationSec === 0 || m.durationSec > 3600))
          return false;
        if (durationFilter === 'long' && m.durationSec <= 3600) return false;
        return true;
      }),
    [library, search, genreFilter, durationFilter]
  );

  const handleDelete = async () => {
    if (!deleteId) return;
    await fetch(`/api/media/${deleteId}`, { method: 'DELETE' });
    setDeleteId(null);
    onReload();
  };

  return (
    <div className="space-y-5">
      {/* ── Continue watching ── */}
      {progress.length > 0 && (
        <div className="rounded-2xl border p-4">
          <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
            <Play className="h-4 w-4 text-[#00e5d0]" /> Reprendre la lecture (foyer)
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {progress.slice(0, 8).map((p) => {
              const pct =
                p.media.durationSec > 0
                  ? Math.min(100, Math.round((p.positionSec / p.media.durationSec) * 100))
                  : 0;
              return (
                <div key={p.media.id} className="w-36 shrink-0">
                  { }
                  <img
                    src={p.media.posterUrl || ''}
                    alt={`Miniature ${p.media.title}`}
                    loading="lazy"
                    className="h-20 w-36 rounded-lg object-cover"
                  />
                  <p className="mt-1 truncate text-xs font-medium">{p.media.title}</p>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[#00e5d0]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {formatDuration(p.positionSec)} • {p.memberName || 'Famille'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Formulaire d'ajout ── */}
      <div className="rounded-2xl border p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Plus className="h-4 w-4 text-[#ff7a59]" /> Ajouter un film / une vidéo (YouTube)
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="m-url">URL YouTube</Label>
            <Input
              id="m-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="m-title">Titre</Label>
            <Input
              id="m-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="American History X"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PLAYLIST_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-genre">Genre</Label>
            <Input
              id="m-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              placeholder="Drame, Action…"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-year">Année</Label>
            <Input
              id="m-year"
              type="number"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="1998"
              min={1880}
              max={2100}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-duration">Durée (minutes)</Label>
            <Input
              id="m-duration"
              type="number"
              value={durationMin}
              onChange={(e) => setDurationMin(e.target.value)}
              placeholder="119"
              min={1}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="m-desc">Description</Label>
            <Input
              id="m-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Un court résumé pour les recommandations IA…"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="m-actors">Acteurs (séparés par des virgules)</Label>
            <Input
              id="m-actors"
              value={actors}
              onChange={(e) => setActors(e.target.value)}
              placeholder="Edward Norton, Edward Furlong"
            />
          </div>
        </div>
        {addError && (
          <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-400">{addError}</p>
        )}
        {added && (
          <p className="mt-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
            Ajouté à la bibliothèque — miniature YouTube récupérée automatiquement.
          </p>
        )}
        <Button
          onClick={addMedia}
          disabled={adding}
          className="mt-3 bg-gradient-to-r from-[#ff7a59] to-[#ff9a80] text-white hover:from-[#ff8a6b] hover:to-[#ffaa90]"
        >
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Ajouter à la bibliothèque
        </Button>
      </div>

      {/* ── Filtres ── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher dans la bibliothèque…"
            className="pl-8"
          />
        </div>
        <Select value={genreFilter} onValueChange={setGenreFilter}>
          <SelectTrigger className="w-[150px] text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les genres</SelectItem>
            {genres.map((g) => (
              <SelectItem key={g} value={g}>{g}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={durationFilter} onValueChange={setDurationFilter}>
          <SelectTrigger className="w-[150px] text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes durées</SelectItem>
            <SelectItem value="short">Moins de 1h</SelectItem>
            <SelectItem value="long">Plus de 1h</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ── Grille bibliothèque ── */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#00e5d0]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-12 text-center">
          <Library className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            Bibliothèque vide — ajoutez votre premier film ci-dessus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {filtered.map((m) => (
            <motion.div
              key={m.id}
              layout
              className="group overflow-hidden rounded-2xl border bg-card"
            >
              <div className="relative">
                { }
                <img
                  src={
                    m.posterUrl ||
                    (m.youtubeId ? `https://i.ytimg.com/vi/${m.youtubeId}/hqdefault.jpg` : '')
                  }
                  alt={`Miniature ${m.title}`}
                  loading="lazy"
                  className="aspect-video w-full object-cover"
                />
                <Badge
                  className="absolute left-2 top-2 border-0 text-[10px] font-bold text-white"
                  style={{ background: badgeColor(m.type) }}
                >
                  {typeLabel(m.type)}
                </Badge>
                <button
                  onClick={() => setDeleteId(m.id)}
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white/80 opacity-0 transition-opacity hover:bg-red-500 group-hover:opacity-100"
                  aria-label={`Supprimer ${m.title}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="p-2.5">
                <p className="truncate text-sm font-semibold">{m.title}</p>
                <p className="text-[11px] text-muted-foreground">
                  {m.genre || '—'}
                  {m.year ? ` • ${m.year}` : ''} • {formatDuration(m.durationSec)}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      <AlertDialog open={deleteId !== null} onOpenChange={(v) => (v ? null : setDeleteId(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce média ?</AlertDialogTitle>
            <AlertDialogDescription>
              Il sera retiré de la bibliothèque et de toutes les playlists qui le contiennent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-red-500 text-white hover:bg-red-600"
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rappel liaison playlists */}
      {library.length > 0 && (
        <button
          onClick={onOpenPlaylists}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#00e5d0]/30 bg-[#00e5d0]/5 py-3 text-sm font-medium text-[#00e5d0] transition-colors hover:bg-[#00e5d0]/10"
        >
          <Sparkles className="h-4 w-4" />
          Bibliothèque prête — composez maintenant une playlist
        </button>
      )}
    </div>
  );
}

/* ═══════════ Composant principal ═══════════ */

export function PlaylistsManager() {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [library, setLibrary] = useState<PlaylistMedia[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('playlists');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Playlist | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [plRes, libRes] = await Promise.all([
        fetch('/api/playlists').then((r) => r.json()),
        fetch('/api/media').then((r) => r.json()),
      ]);
      if (plRes.success) setPlaylists(plRes.playlists);
      if (libRes.success) {
        setLibrary(libRes.media);
        setGenres(libRes.genres || []);
      }
    } catch {
      // silencieux — affichage des données déjà chargées
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (pl: Playlist) => {
    setEditing(pl);
    setDialogOpen(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* ── En-tête ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00e5d0]/10">
            <Film className="h-5 w-5 text-[#00e5d0]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Playlists &amp; Films</h1>
            <p className="text-sm text-muted-foreground">
              {playlists.length} playlist{playlists.length > 1 ? 's' : ''} • {library.length} média
              {library.length > 1 ? 's' : ''} dans la bibliothèque
            </p>
          </div>
        </div>
        <Button
          onClick={openCreate}
          className="bg-gradient-to-r from-[#ff7a59] to-[#ff9a80] text-white hover:from-[#ff8a6b] hover:to-[#ffaa90]"
        >
          <Plus className="h-4 w-4" /> Nouvelle playlist
        </Button>
      </div>

      {/* ── Onglets ── */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-2 sm:w-96">
          <TabsTrigger value="playlists" className="gap-1.5">
            <Clapperboard className="h-3.5 w-3.5" /> Mes playlists
          </TabsTrigger>
          <TabsTrigger value="library" className="gap-1.5">
            <Library className="h-3.5 w-3.5" /> Bibliothèque
          </TabsTrigger>
        </TabsList>

        <TabsContent value="playlists" className="mt-4">
          <PlaylistsTab
            playlists={playlists}
            loading={loading}
            onReload={reload}
            onEdit={openEdit}
            onToggleDetail={(id) => setDetailId((prev) => (prev === id ? null : id))}
            detailId={detailId}
          />
        </TabsContent>

        <TabsContent value="library" className="mt-4">
          <LibraryTab
            library={library}
            genres={genres}
            loading={loading}
            onReload={reload}
            onOpenPlaylists={() => {
              setTab('playlists');
              openCreate();
            }}
          />
        </TabsContent>
      </Tabs>

      {/* ── Dialog création / édition ── */}
      <PlaylistDialog
        open={dialogOpen}
        editing={editing}
        library={library}
        onClose={() => setDialogOpen(false)}
        onSaved={reload}
      />
    </div>
  );
}
