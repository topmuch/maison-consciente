'use client';

/* ═══════════════════════════════════════════════════════════════
   GOOGLE PHOTOS (v45) — CARTE DE CONFIGURATION DU DASHBOARD

   Affichée dans /dashboard/media (Bibliothèque multimédia) :
     • non configuré (vars d'env absentes) → pas-à-pas de setup ;
     • configuré, non connecté → bouton « Connecter Google Photos »
       (consentement OAuth offline, refresh token chiffré en BDD) ;
     • connecté → « Choisir des photos » (Google Picker dans un
       onglet, poll de la session, sync automatique des images dans
       la bibliothèque → slideshow des tablettes), « Synchroniser »,
       « Déconnecter ».
   v44 — autorisation obsolète (scope Picker manquant : connexion
     d'avant la correction ou API non activée) → bannière ambre
     « Réautoriser Google » (needsReconnect de l'API ou code
     GOOGLE_SCOPE_MISSING renvoyé par une action).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Cloud, ExternalLink, Images, Link2, Loader2, LogOut, RefreshCw, Unlink } from 'lucide-react';
import { toast } from 'sonner';

interface Status {
  configured: boolean;
  connected: boolean;
  email: string | null;
  pickedCount: number;
  syncedCount: number;
  lastSyncAt: string | null;
  needsReconnect: boolean;
  redirectUri: string;
}

export function GooglePhotosCard({ onSynced }: { onSynced?: () => void }) {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pickerUri, setPickerUri] = useState<string | null>(null);
  /** v44 — bannière « Réautoriser Google » levée par l'API
      (code GOOGLE_SCOPE_MISSING : autorisation sans le scope Picker). */
  const [scopeBanner, setScopeBanner] = useState<string | null>(null);
  /** v45 — bannière « Photos Picker API non activée » (code
      GOOGLE_API_DISABLED : porte le lien d'activation fourni par
      Google — un clic suffit, aucune réautorisation nécessaire). */
  const [apiDisabled, setApiDisabled] = useState<{ enableUrl: string } | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/photos/google', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success) setStatus(data);
    } catch {
      /* réseau — garde l'état courant */
    }
  }, []);

  /** v44 — traite la réponse d'une action : erreur de scope → bannière
      dédiée (au lieu d'un toast éphémère), API non activée → bannière
      « Activer » avec le lien Google, sinon toast d'erreur. */
  const handleActionError = useCallback(
    (data: { error?: string; code?: string; enableUrl?: string } | undefined, fallback: string) => {
      if (data?.code === 'GOOGLE_SCOPE_MISSING') {
        setScopeBanner(data.error || 'Autorisation Google obsolète — réautorisez Google');
        void loadStatus();
        return;
      }
      if (data?.code === 'GOOGLE_API_DISABLED') {
        setApiDisabled({ enableUrl: data.enableUrl || 'https://console.cloud.google.com/apis/library/photospicker.googleapis.com' });
        toast.error('Photos Picker API désactivée — activez-la via le bouton ci-dessous');
        return;
      }
      toast.error(data?.error || fallback);
    },
    [loadStatus]
  );

  /* Toast de retour OAuth (?google=connecte|erreur) — une seule fois */
  useEffect(() => {
    const g = searchParams.get('google');
    if (!g) return;
    if (g === 'connecte') toast.success('Google Photos connecté — choisissez vos photos');
    else {
      const message = searchParams.get('message');
      toast.error(message || 'Connexion Google Photos impossible');
    }
    // retire les params de l'URL proprement
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('google');
      url.searchParams.delete('message');
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
  }, [searchParams]);

  useEffect(() => {
    void loadStatus();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [loadStatus]);

  const connect = async () => {
    setBusy('connect');
    setScopeBanner(null);
    try {
      const res = await fetch('/api/photos/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start-oauth' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Connexion impossible');
        return;
      }
      window.location.href = data.url; // consentement Google
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setBusy(null);
    }
  };

  const pollSession = useCallback(
    (sessionId: string) => {
      sessionIdRef.current = sessionId;
      let ticks = 0;
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        ticks++;
        if (ticks > 100) {
          // 100 × 3 s = 5 min — la sélection n'a pas abouti
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          toast.warning('Sélection Google non finalisée — réessayez');
          return;
        }
        try {
          const res = await fetch('/api/photos/google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'poll-picker', sessionId }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            if (data?.code === 'GOOGLE_SCOPE_MISSING') {
              setScopeBanner(data.error || 'Autorisation Google obsolète');
              void loadStatus();
            } else if (data?.code === 'GOOGLE_API_DISABLED') {
              setApiDisabled({ enableUrl: data.enableUrl || 'https://console.cloud.google.com/apis/library/photospicker.googleapis.com' });
            } else {
              toast.error(data?.error || 'Sélection Google illisible');
            }
            return;
          }
          if (data.status === 'PICKED') {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            toast.success(`${data.synced ?? 0} photo(s) importée(s) de Google Photos`);
            onSynced?.();
            void loadStatus();
          }
          if (data.status === 'EXPIRED') {
            if (pollRef.current) clearInterval(pollRef.current);
            pollRef.current = null;
            toast.warning(data.error || 'Sélection expirée — rouvrez le sélecteur');
          }
        } catch {
          /* réseau — prochain tick */
        }
      }, 3000);
    },
    [loadStatus, onSynced]
  );

  const openPicker = async () => {
    setBusy('picker');
    setApiDisabled(null);
    try {
      const res = await fetch('/api/photos/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open-picker' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        handleActionError(data, 'Ouverture du sélecteur impossible');
        return;
      }
      window.open(data.pickerUri, '_blank', 'noopener');
      setPickerUri(data.pickerUri);
      toast.info('Sélectionnez vos photos dans l\u2019onglet Google — l\u2019import démarre automatiquement');
      pollSession(data.sessionId);
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setBusy(null);
    }
  };

  const syncNow = async () => {
    setBusy('sync');
    setApiDisabled(null);
    try {
      const res = await fetch('/api/photos/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        handleActionError(data, 'Synchronisation impossible');
        return;
      }
      toast.success(data.message || 'Photos synchronisées');
      onSynced?.();
      void loadStatus();
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    try {
      const res = await fetch('/api/photos/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Déconnexion impossible');
        return;
      }
      toast.success('Google Photos déconnecté');
      void loadStatus();
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setBusy(null);
    }
  };

  /* ── Rendu ── */
  return (
    <div className="glass rounded-2xl border border-[var(--accent-primary)]/25 p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15">
            <Cloud className="h-5 w-5 text-[var(--accent-primary)]" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-foreground">Google Photos</h2>
            <p className="text-xs text-foreground/60">
              Importez les photos de votre album Google — elles alimentent l&apos;écran de veille des tablettes.
            </p>
          </div>
        </div>
        {status?.connected && (
          <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {status.email ?? 'Connecté'}
          </span>
        )}
      </div>

      {!status ? (
        <div className="mt-4 flex h-12 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-foreground/30" />
        </div>
      ) : !status.configured ? (
        /* ── Pas-à-pas de configuration (vars d'env absentes) ── */
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <p className="text-sm font-semibold text-foreground">
            Configuration requise (une fois, 5 minutes) :
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-foreground/70">
            <li>
              Sur <span className="font-semibold">console.cloud.google.com</span> : créez un projet, puis activez
              l&apos;API <span className="font-semibold">Photos Picker API</span> (API et services → Bibliothèque).
            </li>
            <li>
              Écran de consentement OAuth : type « Externe », ajoutez votre adresse Gmail comme utilisateur test,
              ajoutez le scope{' '}
              <span className="font-mono text-[10px]">photospicker.mediaitems.readonly</span>.
            </li>
            <li>
              Identifiants → Créer « ID client OAuth » type « Application Web » → URI de redirection autorisée :
              <br />
              <span className="mt-1 inline-block break-all rounded bg-black/5 dark:bg-white/10 px-2 py-1 font-mono text-[11px] text-foreground">
                {status.redirectUri}
              </span>
            </li>
            <li>
              Copiez l&apos;« ID client » et le « Secret » dans les variables d&apos;environnement du dashboard
              (Coolify) : <span className="font-mono text-[11px]">GOOGLE_CLIENT_ID</span> et{' '}
              <span className="font-mono text-[11px]">GOOGLE_CLIENT_SECRET</span>, puis redéployez.
            </li>
          </ol>
        </div>
      ) : !status.connected ? (
        /* ── Configuré, non connecté ── */
        <div className="mt-4">
          <button
            onClick={() => void connect()}
            disabled={busy === 'connect'}
            className="flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50"
          >
            {busy === 'connect' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Link2 className="h-4 w-4" />
            )}
            Connecter Google Photos
          </button>
          <p className="mt-2 text-xs text-foreground/50">
            Vous serez invité à autoriser Maellis à lire UNIQUEMENT les photos que vous sélectionnerez.
          </p>
        </div>
      ) : (
        /* ── Connecté ── */
        <div className="mt-4">
          {status.needsReconnect && (
            <div className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                Autorisation Google obsolète — le scope Photos Picker manque.
              </p>
              <p className="mt-1 text-xs text-foreground/70">
                Votre connexion Google date d&apos;une autorisation sans l&apos;accès au
                sélecteur de photos (ou la « Photos Picker API » n&apos;est pas activée dans
                Google Cloud — étape 1 ci-dessous). Une reconnexion simple ne suffit pas :
                Google exige une NOUVELLE autorisation complète.
              </p>
              <button
                onClick={() => void connect()}
                disabled={busy !== null}
                className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50"
              >
                {busy === 'connect' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Link2 className="h-4 w-4" />
                )}
                Réautoriser Google
              </button>
            </div>
          )}
          {apiDisabled && (
            /* v45 — Photos Picker API non activée dans le projet Google
               Cloud : bannière rouge + lien d'activation DIRECT (fourni
               par Google, pointe vers le bon projet) + guide 3 étapes.
               Contrairement à needsReconnect, AUCUNE réautorisation
               n'est demandée : la connexion Google est correcte. */
            <div className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4">
              <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                Photos Picker API non activée dans votre projet Google Cloud.
              </p>
              <p className="mt-1 text-xs text-foreground/70">
                Votre connexion Google est correcte — c&apos;est l&apos;API elle-même qu&apos;il
                faut activer une seule fois (bouton ci-dessous, projet déjà sélectionné).
              </p>
              <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-xs text-foreground/70">
                <li>Cliquez sur « Activer la Photos Picker API » puis sur le bouton <span className="font-semibold">Activer</span> chez Google.</li>
                <li>Attendez 2 à 5 minutes (propagation chez Google).</li>
                <li>Revenez ici et cliquez à nouveau sur « Choisir des photos ».</li>
              </ol>
              <a
                href={apiDisabled.enableUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-90"
              >
                <ExternalLink className="h-4 w-4" />
                Activer la Photos Picker API
              </a>
            </div>
          )}
          {scopeBanner && !status.needsReconnect && (
            <div className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                {scopeBanner}
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void openPicker()}
              disabled={busy !== null}
              className="flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50"
            >
              {busy === 'picker' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Images className="h-4 w-4" />
              )}
              Choisir des photos
            </button>
            <button
              onClick={() => void syncNow()}
              disabled={busy !== null || status.pickedCount === 0}
              className="flex items-center gap-2 rounded-xl border border-foreground/15 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5 disabled:opacity-40"
            >
              {busy === 'sync' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Synchroniser
            </button>
            <button
              onClick={() => void disconnect()}
              disabled={busy !== null}
              className="flex items-center gap-2 rounded-xl border border-red-500/30 px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10 disabled:opacity-40"
            >
              {busy === 'disconnect' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Unlink className="h-4 w-4" />
              )}
              Déconnecter
            </button>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-foreground/55">
            <Images className="h-3.5 w-3.5" />
            {status.pickedCount} photo(s) choisie(s) · {status.syncedCount} synchronisée(s) dans la
            bibliothèque
            {status.lastSyncAt
              ? ` · dernière sync ${new Date(status.lastSyncAt).toLocaleString('fr-FR')}`
              : ''}
          </p>
          {pickerUri && (
            <a
              href={pickerUri}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              Rouvrir l&apos;onglet de sélection Google
            </a>
          )}
          <p className="mt-1 text-[11px] text-foreground/40">
            Les photos choisies sont copiées dans la bibliothèque du foyer (aucun appel Google à
            l&apos;affichage — fonctionne hors-ligne). Rouvrez le sélecteur pour ajouter d&apos;autres
            photos.
          </p>
        </div>
      )}
    </div>
  );
}
