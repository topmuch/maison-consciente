'use client';

/* ═══════════════════════════════════════════════════════════════
   ÉCRAN TV — « Associer cette TV » (ouvert dans le navigateur TV)

   1. Crée une session valable 10 minutes (POST /api/tv/pairing)
   2. Affiche un GRAND QR (= /tv/pair?token=…) + le code à 12
      chiffres (saisie manuelle de secours) + compte à rebours
   3. Polling toutes les 2,5 s :
      CONNECTED → écran de bienvenue → lecteur piloté /tv?pair=…
      EXPIRED / REVOKED → régénération automatique d'un nouveau QR
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { QrdomotikMark } from './qrdomotik-mark';
import { Smartphone, Tv2, Wifi, RefreshCw } from 'lucide-react';

type Phase = 'loading' | 'waiting' | 'connected' | 'redirecting' | 'error';

export function TvPairDisplay({
  zoneSlug,
  zoneName,
  householdName,
}: {
  zoneSlug: string;
  zoneName: string;
  householdName: string;
}) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [code, setCode] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [connectedBy, setConnectedBy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const regenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Création de session + QR */
  const createSession = useCallback(async () => {
    setPhase('loading');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/tv/pairing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneSlug }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        pairingCode?: string;
        token?: string;
        pairUrl?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!json.success || !json.pairingCode || !json.token || !json.pairUrl) {
        throw new Error(json.error || 'Session impossible');
      }
      setCode(json.pairingCode);
      setToken(json.token);
      setSecondsLeft(
        json.expiresAt
          ? Math.max(10, Math.floor((new Date(json.expiresAt).getTime() - Date.now()) / 1000))
          : 600,
      );
      setPhase('waiting');
      // QR via l'endpoint public existant (SVG inline)
      void fetch(`/api/qrcode/tv?url=${encodeURIComponent(json.pairUrl)}`)
        .then((r) => r.json())
        .then((qr: { success?: boolean; svg?: string }) => {
          if (qr.success && qr.svg) setQrSvg(qr.svg);
        })
        .catch(() => setQrSvg(null));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau');
      setPhase('error');
    }
  }, [zoneSlug]);

  useEffect(() => {
    void createSession();
    return () => {
      if (regenTimer.current) clearTimeout(regenTimer.current);
    };
  }, [createSession]);

  /* Compte à rebours visuel */
  useEffect(() => {
    if (phase !== 'waiting') return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [phase]);

  /* Polling du statut */
  useEffect(() => {
    if (phase !== 'waiting' || !token) return;
    let stopped = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/tv/pairing/status?token=${encodeURIComponent(token)}`);
        const json = (await res.json()) as {
          success?: boolean;
          status?: string;
          connectedBy?: string | null;
        };
        if (stopped || !json.success) return;
        if (json.status === 'CONNECTED') {
          setConnectedBy(json.connectedBy ?? null);
          setPhase('connected');
          // Passage au lecteur piloté après le message de bienvenue
          regenTimer.current = setTimeout(() => {
            setPhase('redirecting');
            window.location.replace(`/tv?pair=${encodeURIComponent(token)}`);
          }, 2800);
        } else if (json.status === 'EXPIRED' || json.status === 'REVOKED') {
          void createSession(); // nouveau QR automatique
        }
      } catch {
        /* réseau — on retentera au prochain tick */
      }
    };
    const t = setInterval(poll, 2500);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [phase, token, createSession]);

  const mm = Math.floor(secondsLeft / 60);
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const groups = code ? `${code.slice(0, 3)} ${code.slice(3, 6)} ${code.slice(6, 9)} ${code.slice(9, 12)}` : '';

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b0817] p-6 text-center">
      {/* Halo ambiance */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(600px 320px at 50% 12%, rgba(212,168,83,0.10), transparent 70%), radial-gradient(700px 420px at 50% 100%, rgba(124,58,237,0.12), transparent 70%)',
        }}
      />

      {/* Marque */}
      <div className="relative z-10 mb-8 flex flex-col items-center gap-3">
        <QrdomotikMark className="h-16 w-auto" />
        <p className="text-[13px] font-semibold uppercase tracking-[0.3em] text-white/40">
          {householdName} — {zoneName}
        </p>
      </div>

      {phase === 'loading' && (
        <p className="relative z-10 text-lg text-white/60">Préparation de l&apos;association…</p>
      )}

      {phase === 'error' && (
        <div className="relative z-10">
          <p className="mb-4 text-lg font-semibold text-[#f87171]">{errorMsg}</p>
          <button
            onClick={() => void createSession()}
            className="rounded-2xl bg-white/10 px-8 py-4 text-base font-bold text-white hover:bg-white/15"
          >
            Réessayer
          </button>
        </div>
      )}

      {phase === 'waiting' && code && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-10 flex w-full max-w-4xl flex-col items-center"
        >
          <p className="mb-2 flex items-center gap-2 text-2xl font-bold text-white">
            <Tv2 className="h-7 w-7" />
            Associer cette TV
          </p>
          <p className="mb-8 max-w-xl text-base leading-relaxed text-white/55">
            Scannez le QR avec l&apos;app <strong className="text-white/80">QRdomotik</strong> —
            ou entrez le code ci-dessous dans «&nbsp;Diffuser sur TV&nbsp;».
          </p>

          <div className="flex flex-col items-center gap-10 md:flex-row md:gap-14">
            {/* QR géant */}
            <div className="rounded-[2rem] bg-white p-6 shadow-[0_20px_80px_rgba(0,0,0,0.55)]">
              {qrSvg ? (
                <div
                  className="h-56 w-56 [&>svg]:h-full [&>svg]:w-full md:h-72 md:w-72"
                  role="img"
                  aria-label="QR d'association de la TV"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center md:h-72 md:w-72">
                  <RefreshCw className="h-8 w-8 animate-spin text-black/30" />
                </div>
              )}
            </div>

            {/* Code 12 chiffres + infos */}
            <div className="flex flex-col items-center gap-5">
              <p className="text-sm font-semibold uppercase tracking-[0.25em] text-white/40">
                Ou tapez le code
              </p>
              <p
                className="font-mono text-4xl font-black tracking-[0.12em] text-white md:text-5xl"
                style={{ textShadow: '0 4px 30px rgba(212,168,83,0.35)' }}
              >
                {groups}
              </p>
              <p className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-5 py-2 text-sm text-white/55">
                <Wifi className="h-4 w-4" />
                Valable {mm}:{ss} — usage unique
              </p>
              <p className="flex items-center gap-2 text-[13px] text-white/35">
                <Smartphone className="h-4 w-4" />
                Le téléphone devient la télécommande
              </p>
            </div>
          </div>
        </motion.div>
      )}

      {(phase === 'connected' || phase === 'redirecting') && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative z-10 flex flex-col items-center gap-5"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 14 }}
            className="flex h-24 w-24 items-center justify-center rounded-full"
            style={{ background: 'rgba(74,222,128,0.15)', border: '2px solid rgba(74,222,128,0.5)' }}
          >
            <Smartphone className="h-11 w-11 text-[#4ade80]" />
          </motion.div>
          <p className="text-3xl font-black text-white">
            TV connectée{connectedBy ? ` — bienvenue ${connectedBy}` : ''} !
          </p>
          <p className="text-base text-white/55">
            {phase === 'redirecting'
              ? 'Ouverture du lecteur…'
              : 'Le téléphone contrôle maintenant cette TV'}
          </p>
        </motion.div>
      )}

      <p className="absolute bottom-6 left-0 right-0 z-10 text-xs text-white/30">
        QRdomotik — Votre maison intelligente
      </p>
    </main>
  );
}
