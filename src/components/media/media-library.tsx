'use client';

/* ═══════════════════════════════════════════════════════
   BIBLIOTHÈQUE MULTIMÉDIA (Phase 2)

   Upload (max 20 Mo, images/vidéos/audio/pdf), grille de
   vignettes, aperçu plein écran, suppression. Les médias
   apparaissent ensuite sur les QR via MediaLibraryCard.
   ═══════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  Trash2,
  Loader2,
  FileText,
  Film,
  Music,
  ImageIcon,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatBytes, mediaKindLabel, isImage, isVideo, isAudio } from '@/lib/media-utils';
import { GooglePhotosCard } from '@/components/media/google-photos-card';

interface MediaItemMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export default function MediaLibrary() {
  const [items, setItems] = useState<MediaItemMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<MediaItemMeta | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchItems = useCallback(async () => {
    try {
      const res = await fetch('/api/media');
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } catch {
      // keep current list
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  /* ─── Upload (fichier → base64 → POST) ─── */
  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setUploading(true);
      let ok = 0;
      let failed = 0;
      for (const file of Array.from(files)) {
        try {
          const buffer = await file.arrayBuffer();
          let binary = '';
          const bytes = new Uint8Array(buffer);
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
          }
          const dataBase64 = btoa(binary);
          const res = await fetch('/api/media', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              dataBase64,
            }),
          });
          if (res.ok) {
            ok++;
          } else {
            const err = await res.json().catch(() => null);
            toast.error(`${file.name} : ${err?.error || 'échec'}`);
            failed++;
          }
        } catch {
          failed++;
        }
      }
      if (ok > 0) toast.success(`${ok} fichier${ok > 1 ? 's' : ''} ajouté${ok > 1 ? 's' : ''} à la bibliothèque`);
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      fetchItems();
    },
    [fetchItems],
  );

  /* ─── Suppression ─── */
  const handleDelete = useCallback(
    async (item: MediaItemMeta) => {
      if (!window.confirm(`Supprimer « ${item.name} » ?`)) return;
      try {
        const res = await fetch(`/api/media?id=${item.id}`, { method: 'DELETE' });
        if (res.ok) {
          toast.success('Média supprimé');
          setItems((prev) => prev.filter((i) => i.id !== item.id));
        } else {
          toast.error('Erreur lors de la suppression');
        }
      } catch {
        toast.error('Erreur réseau');
      }
    },
    [],
  );

  const kindOf = (mime: string) => mediaKindLabel(mime);

  return (
    <div className="space-y-5">
      {/* ─── Header + upload ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-serif font-semibold text-foreground">Bibliothèque multimédia</h1>
          <p className="text-xs text-foreground/60 mt-0.5">
            Photos, vidéos et documents du foyer — partagez-les sur les QR des pièces.
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*,audio/*,application/pdf"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/30 text-[var(--accent-primary)] text-sm font-medium hover:bg-[var(--accent-primary)]/25 transition-colors cursor-pointer disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          {uploading ? 'Envoi en cours…' : 'Ajouter des fichiers'}
        </button>
      </div>

      {/* ─── GOOGLE PHOTOS (v41) — import de l'album Google ─── */}
      <Suspense fallback={null}>
        <GooglePhotosCard onSynced={fetchItems} />
      </Suspense>

      {/* ─── Grille ─── */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
        </div>
      ) : items.length === 0 ? (
        <div className="glass rounded-xl py-16 text-center">
          <ImageIcon className="w-10 h-10 text-foreground/20 mx-auto mb-3" />
          <p className="text-sm text-foreground/50">La bibliothèque est vide</p>
          <p className="text-xs text-foreground/40 mt-1">
            Ajoutez vos premières photos ou vidéos avec le bouton ci-dessus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          <AnimatePresence mode="popLayout">
            {items.map((item) => {
              const kind = kindOf(item.mimeType);
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.2 }}
                  className="group relative glass rounded-xl overflow-hidden"
                >
                  {/* Vignette */}
                  <button
                    onClick={() => setPreview(item)}
                    className="block w-full aspect-[4/3] bg-black/30 cursor-pointer"
                    aria-label={`Aperçu de ${item.name}`}
                  >
                    {isImage(item.mimeType) ? (
                       
                      <img
                        src={`/api/media?id=${item.id}`}
                        alt={item.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                        {isVideo(item.mimeType) ? (
                          <Film className="w-8 h-8 text-[var(--accent-primary)]/70" />
                        ) : isAudio(item.mimeType) ? (
                          <Music className="w-8 h-8 text-[var(--accent-primary)]/70" />
                        ) : (
                          <FileText className="w-8 h-8 text-[var(--accent-primary)]/70" />
                        )}
                        <span className="text-2xl">{kind.emoji}</span>
                      </div>
                    )}
                  </button>

                  {/* Infos */}
                  <div className="p-2.5">
                    <p className="text-xs font-medium text-foreground truncate" title={item.name}>
                      {item.name}
                    </p>
                    <p className="text-[10px] text-foreground/50 mt-0.5">
                      {kind.label} · {formatBytes(item.size)}
                    </p>
                  </div>

                  {/* Supprimer */}
                  <button
                    onClick={() => handleDelete(item)}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white/70 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                    aria-label={`Supprimer ${item.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* ─── Aperçu plein écran ─── */}
      <AnimatePresence>
        {preview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreview(null)}
          >
            <button
              className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              onClick={() => setPreview(null)}
              aria-label="Fermer l'aperçu"
            >
              <X className="w-5 h-5" />
            </button>
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              className="max-w-full max-h-full flex flex-col gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              {isImage(preview.mimeType) && (
                 
                <img
                  src={`/api/media?id=${preview.id}`}
                  alt={preview.name}
                  className="max-w-[90vw] max-h-[80vh] object-contain rounded-xl"
                />
              )}
              {isVideo(preview.mimeType) && (
                <video
                  src={`/api/media?id=${preview.id}`}
                  controls
                  autoPlay
                  className="max-w-[90vw] max-h-[80vh] rounded-xl"
                />
              )}
              {isAudio(preview.mimeType) && (
                <audio src={`/api/media?id=${preview.id}`} controls autoPlay className="w-[320px]" />
              )}
              {!isImage(preview.mimeType) && !isVideo(preview.mimeType) && !isAudio(preview.mimeType) && (
                <iframe
                  src={`/api/media?id=${preview.id}`}
                  title={preview.name}
                  className="w-[85vw] h-[80vh] rounded-xl bg-white"
                />
              )}
              <p className="text-center text-xs text-white/60">
                {preview.name} · {formatBytes(preview.size)}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
