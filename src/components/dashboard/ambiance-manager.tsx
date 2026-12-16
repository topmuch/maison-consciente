'use client';

/* ═══════════════════════════════════════════════════════════════
   AMBIANCE MANAGER — Gestion des ambiances sonores + rappel vidéo
   - Liste des ambiances (bibliothèque globale + celles du foyer)
   - Ajout : titre, catégorie, URL audio directe (mp3/wav/ogg)
   - Écoute d'essai, activer/désactiver, supprimer (foyer seulement)
   - Carte vidéo : la vidéo YouTube se configure PAR ZONE
     (Zones & QR → éditer → Multimédia) — affichée au scan
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import {
  Info,
  Music,
  Pause,
  Play,
  Plus,
  Power,
  Trash2,
  Video,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface Soundscape {
  id: string;
  householdId: string | null;
  title: string;
  category: string;
  sourceType: string;
  url: string;
  isActive: boolean;
}

const CATEGORIES = [
  { value: 'nature', label: 'Nature' },
  { value: 'instrumental', label: 'Instrumental' },
  { value: 'urban', label: 'Urbain' },
  { value: 'musique', label: 'Musique' },
  { value: 'relaxation', label: 'Relaxation' },
];

/* Presets locaux inclus dans l'app (public/audio/seasons) */
const PRESETS = [
  { emoji: '🌧️', title: "Pluie d'été", url: '/audio/seasons/rain-summer.wav', category: 'nature' },
  { emoji: '🐦', title: 'Oiseaux du printemps', url: '/audio/seasons/birds-spring.wav', category: 'nature' },
  { emoji: '🍂', title: "Vent d'automne", url: '/audio/seasons/wind-autumn.wav', category: 'nature' },
  { emoji: '🔥', title: 'Feu de cheminée', url: '/audio/seasons/fireplace-winter.wav', category: 'nature' },
];

export default function AmbianceManager({ onOpenZones }: { onOpenZones?: () => void }) {
  const [soundscapes, setSoundscapes] = useState<Soundscape[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('nature');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const fetchSoundscapes = async () => {
    try {
      const res = await fetch('/api/soundscapes');
      const data = await res.json();
      if (data.success) setSoundscapes(data.soundscapes);
    } catch {
      /* silencieux */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSoundscapes();
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const stopAudio = () => {
    audioRef.current?.pause();
    setPlayingId(null);
  };

  const preview = (s: Soundscape) => {
    if (playingId === s.id) {
      stopAudio();
      return;
    }
    if (s.sourceType === 'youtube') {
      toast.info('Lien YouTube — jouez-le via le widget Multimédia de la zone.');
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.volume = 0.7;
    }
    const audio = audioRef.current;
    audio.pause();
    audio.src = s.url;
    audio.loop = true;
    audio.play()
      .then(() => setPlayingId(s.id))
      .catch(() => toast.error('Lecture impossible — vérifiez le lien audio.'));
  };

  const addSoundscape = async () => {
    if (!title.trim() || !url.trim() || adding) return;
    setAdding(true);
    try {
      const res = await fetch('/api/soundscapes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, category, url, sourceType: 'local' }),
      });
      const data = await res.json();
      if (data.success) {
        setSoundscapes((prev) => [data.soundscape, ...prev]);
        setTitle('');
        setUrl('');
        toast.success('Ambiance ajoutée — visible au scan des zones');
      } else {
        toast.error(data.error || "Impossible d'ajouter l'ambiance");
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setAdding(false);
    }
  };

  const toggleActive = async (s: Soundscape) => {
    setSoundscapes((prev) =>
      prev.map((x) => (x.id === s.id ? { ...x, isActive: !x.isActive } : x))
    );
    try {
      const res = await fetch('/api/soundscapes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: s.id, isActive: !s.isActive }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      toast.success(data.soundscape.isActive ? 'Ambiance activée' : 'Ambiance désactivée');
    } catch (err) {
      setSoundscapes((prev) =>
        prev.map((x) => (x.id === s.id ? { ...x, isActive: s.isActive } : x))
      );
      toast.error(err instanceof Error ? err.message : 'Échec de la modification');
    }
  };

  const remove = async (s: Soundscape) => {
    if (s.householdId === null) {
      toast.error('Bibliothèque globale — non supprimable');
      return;
    }
    if (playingId === s.id) stopAudio();
    const prevList = soundscapes;
    setSoundscapes((prev) => prev.filter((x) => x.id !== s.id));
    try {
      const res = await fetch(`/api/soundscapes?id=${s.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      toast.success('Ambiance supprimée');
    } catch (err) {
      setSoundscapes(prevList);
      toast.error(err instanceof Error ? err.message : 'Échec de la suppression');
    }
  };

  const isYoutube = url.includes('youtube.com') || url.includes('youtu.be');
  const owned = soundscapes.filter((s) => s.householdId !== null);
  const global = soundscapes.filter((s) => s.householdId === null);

  return (
    <div className="glass rounded-xl shadow-sm">
      {/* ── Header ── */}
      <div className="p-5 pb-4 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#a855f7]/12">
            <Music className="h-4.5 w-4.5 text-[#a855f7]" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-serif font-semibold tracking-tight leading-tight">
              Ambiances Sonores & Vidéo
            </h2>
            <p className="text-xs text-muted-foreground truncate">
              Sons jouables au scan des zones · vidéo YouTube par pièce
            </p>
          </div>
        </div>
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/60">
          {soundscapes.filter((s) => s.isActive).length} actives
        </span>
      </div>

      <div className="p-5 space-y-5">
        {/* ── Carte VIDÉO : configuration par zone ── */}
        <div className="rounded-xl border border-[#3ee6a0]/20 bg-[#3ee6a0]/[0.05] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#3ee6a0]/15">
              <Video className="h-4 w-4 text-[#3ee6a0]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Vidéo d&apos;une pièce (YouTube)</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Chaque zone a son propre champ <strong>Multimédia</strong> : ouvrez{' '}
                <strong>Zones &amp; QR</strong> → bouton modifier d&apos;une zone → collez votre
                URL YouTube (recette pour la cuisine, film pour la chambre…) + un titre. La vidéo
                s&apos;affiche directement sur la page de scan de la pièce.
              </p>
              {onOpenZones && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onOpenZones}
                  className="mt-2.5 h-8 rounded-lg border-[#3ee6a0]/30 text-[#3ee6a0] hover:bg-[#3ee6a0]/10 hover:text-[#3ee6a0]"
                >
                  Ouvrir Zones &amp; QR
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* ── Formulaire d'ajout ── */}
        <div className="rounded-xl border border-border bg-muted/20 p-4">
          <p className="mb-3 text-sm font-semibold flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#a855f7]" />
            Ajouter une ambiance sonore
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_2fr] gap-2.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre (ex : Pluie douce)"
              maxLength={100}
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#a855f7]/40"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 rounded-lg border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-[#a855f7]/40"
              aria-label="Catégorie"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="URL audio directe (https://…/son.mp3 ou /audio/…)"
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-[#a855f7]/40"
            />
          </div>

          {isYoutube && (
            <p className="mt-2.5 flex items-start gap-1.5 text-xs text-[#ff6b4a]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Les liens YouTube ne se lisent pas ici — utilisez le champ Multimédia d&apos;une
              zone pour les vidéos. Une ambiance doit être un lien audio direct (.mp3, .wav, .ogg).
            </p>
          )}

          {/* Presets locaux */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Inclus :</span>
            {PRESETS.map((p) => (
              <button
                key={p.url}
                onClick={() => {
                  setTitle(p.title);
                  setUrl(p.url);
                  setCategory(p.category);
                }}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] transition-colors hover:border-[#a855f7]/40 hover:bg-[#a855f7]/[0.08]"
              >
                {p.emoji} {p.title}
              </button>
            ))}
          </div>

          <Button
            onClick={addSoundscape}
            disabled={adding || !title.trim() || !url.trim()}
            className="mt-3 h-10 w-full rounded-lg bg-[#a855f7] text-white hover:bg-[#9333ea] sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            {adding ? 'Ajout…' : 'Ajouter cette ambiance'}
          </Button>
        </div>

        {/* ── Ambiances du foyer ── */}
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70">
            Ambiances du foyer ({owned.length})
          </p>
          {loading ? (
            <div className="space-y-2">
              {[0, 1].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/40" />
              ))}
            </div>
          ) : owned.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
              Aucune ambiance du foyer — ajoutez-en une ci-dessus pour la rendre disponible au
              scan des pièces.
            </p>
          ) : (
            <div className="space-y-2">
              {owned.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5"
                >
                  <button
                    onClick={() => preview(s)}
                    disabled={s.sourceType === 'youtube'}
                    aria-label={`Écouter ${s.title}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#a855f7]/12 text-[#a855f7] transition-transform hover:scale-105 disabled:opacity-40"
                  >
                    {playingId === s.id ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {s.title}
                      {!s.isActive && (
                        <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          inactive
                        </span>
                      )}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {s.category} · {s.url}
                    </p>
                  </div>
                  {s.householdId !== null && (
                    <>
                      <button
                        onClick={() => toggleActive(s)}
                        aria-label={s.isActive ? 'Désactiver' : 'Activer'}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted"
                      >
                        <Power
                          className={`h-4 w-4 ${s.isActive ? 'text-[#3ee6a0]' : 'text-muted-foreground/50'}`}
                        />
                      </button>
                      <button
                        onClick={() => remove(s)}
                        aria-label={`Supprimer ${s.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground/50 transition-colors hover:bg-[#ff6b4a]/10 hover:text-[#ff6b4a]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Bibliothèque globale (lecture seule) ── */}
        {global.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70">
              Bibliothèque globale ({global.length}) — lecture seule
            </p>
            <div className="space-y-2">
              {global.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5"
                >
                  <button
                    onClick={() => preview(s)}
                    aria-label={`Écouter ${s.title}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-transform hover:scale-105"
                  >
                    {playingId === s.id ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.title}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{s.category}</p>
                  </div>
                  <Power
                    className={`h-4 w-4 shrink-0 ${s.isActive ? 'text-[#3ee6a0]' : 'text-muted-foreground/40'}`}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
