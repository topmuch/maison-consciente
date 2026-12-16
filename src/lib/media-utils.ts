/* ═══════════════════════════════════════════════════════
   MEDIA UTILS — Bibliothèque multimédia (Phase 2)

   Validation MIME, limites de taille, icônes et formatage
   partagés entre /api/media et la bibliothèque UI.
   ═══════════════════════════════════════════════════════ */

/** Taille max d'un fichier : 20 Mo */
export const MAX_MEDIA_SIZE = 20 * 1024 * 1024;

/** Types MIME autorisés (bibliothèque familiale) */
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'application/pdf',
] as const;

export function isAllowedMimeType(mime: string): boolean {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mime);
}

export function isImage(mime: string): boolean {
  return mime.startsWith('image/');
}

export function isVideo(mime: string): boolean {
  return mime.startsWith('video/');
}

export function isAudio(mime: string): boolean {
  return mime.startsWith('audio/');
}

export function isPdf(mime: string): boolean {
  return mime === 'application/pdf';
}

/** Taille lisible ex: "1,8 Mo" */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

/** Emoji/label du type pour l'UI */
export function mediaKindLabel(mime: string): { emoji: string; label: string } {
  if (isImage(mime)) return { emoji: '🖼️', label: 'Image' };
  if (isVideo(mime)) return { emoji: '🎬', label: 'Vidéo' };
  if (isAudio(mime)) return { emoji: '🎵', label: 'Audio' };
  if (isPdf(mime)) return { emoji: '📄', label: 'PDF' };
  return { emoji: '📦', label: 'Fichier' };
}

/** Nom de fichier assaini (garde extension, supprime chemins) */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() || 'fichier';
  return base.replace(/[^\p{L}\p{N}\-_. ]/gu, '_').slice(0, 120).trim() || 'fichier';
}
